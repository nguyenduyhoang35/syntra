import { UNKNOWN, expandBraces, readAnsiQuoted, readBalanced, readSingleQuoted, trimValue } from './shell-text';

export type RedirectKind = 'read' | 'write' | 'dup';

/** One simple command of a shell text: its words after quoting, braces and known variables are applied. */
export interface ShellCommand {
  words: string[];
  redirects: Array<{ kind: RedirectKind; target: string }>;
  /** Body of a here-document or here-string fed to the command. */
  input: string;
  /** Command lines inside `$(…)`, backticks, `<(…)` and `>(…)`. */
  nested: string[];
  /** The command whose output is piped into this one. */
  pipedFrom: ShellCommand | null;
}

export interface ParsedShell {
  commands: ShellCommand[];
  /** Number of values of each `for … in` list, in order. */
  loops: number[];
  /** True when a quote, bracket or here-document is left open. */
  incomplete: boolean;
}

type Expect = 'heredoc' | 'heredoc-' | 'herestring' | RedirectKind;
type Quoting = 'none' | 'part' | 'all';

interface Draft extends ShellCommand {
  expect: Expect | null;
}

interface PendingHeredoc {
  command: Draft;
  tag: string;
  strip: boolean;
  quoted: boolean;
}

/** Words after which `NAME=value` is still an assignment, and which precede the command they guard. */
const COMMAND_PREFIX = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '{', '!']);
const ARITHMETIC_PREFIX = new Set([...COMMAND_PREFIX, 'for']);
const DECLARATIONS = new Set(['export', 'declare', 'local', 'readonly', 'typeset']);
const READERS = new Set(['read', 'mapfile', 'readarray', 'getopts']);
const DIRECTORY_CHANGES = new Set(['cd', 'pushd', 'popd']);
const CONTROL = new Set([';', '|', '\n', '(', ')', '&']);
const REDIRECT_OPERATOR = /^(?:<<<|<<-|<<|<&|<>|<|&>>|&>|>>|>\||>&|>)/;
const REDIRECT_KINDS: Record<string, Expect> = { '<<<': 'herestring', '<<-': 'heredoc-', '<<': 'heredoc', '<': 'read', '<&': 'dup', '>&': 'dup' };
const ECHO_LITERAL = /^\s*(?:echo|printf)\s+(?:-n\s+)?(["']?)([\w./ =:@+-]*)\1\s*$/;
const BODY_SUBSTITUTION = /\$\(([^()]*)\)|`([^`]*)`/g;

function hasContent(command: Draft): boolean {
  return command.words.length > 0 || command.nested.length > 0 || command.redirects.length > 0 || command.input !== '';
}

/** Single pass over a shell text. Nothing is run: command output and unset variables become {@link UNKNOWN}. */
class ShellParser {
  private readonly commands: ShellCommand[] = [];
  private readonly loops: number[] = [];
  private readonly pending: PendingHeredoc[] = [];
  private incomplete = false;
  private command: Draft | null = null;
  private word: string | null = null;
  private quoting: Quoting = 'none';
  private index = 0;
  private piped: ShellCommand | null = null;
  private readonly handlers: Record<string, () => void> = {
    '\\': () => this.escape(),
    '`': () => this.backtick(false),
    "'": () => this.singleQuote(),
    '"': () => this.doubleQuote(),
    $: () => this.dollarWord(),
    ' ': () => this.space(),
    '\t': () => this.space(),
    '\r': () => this.space(),
  };

  constructor(
    private readonly text: string,
    private readonly env: Record<string, string>,
    private readonly pick: number,
  ) {}

  parse(): ParsedShell {
    while (this.index < this.text.length) this.step(this.text[this.index]!);
    this.endCommand();
    if (this.pending.length > 0) this.incomplete = true;
    return { commands: this.commands, loops: this.loops, incomplete: this.incomplete };
  }

  private step(char: string): void {
    const handler = this.handlers[char];
    if (handler) handler();
    else if (!this.operator(char)) {
      this.add(char, false);
      this.index += 1;
    }
  }

  private operator(char: string): boolean {
    const next = this.text[this.index + 1];
    if (char === '#' && this.word === null) this.comment();
    else if (char === '(' && next === '(' && this.startsArithmetic()) this.arithmetic();
    else if ((char === '<' || char === '>') && next === '(') this.processSubstitution();
    else if (char === '<' || char === '>' || (char === '&' && next === '>')) this.redirect();
    else if (CONTROL.has(char)) this.control(char);
    else return false;
    return true;
  }

  private ensure(): Draft {
    this.command ??= { words: [], redirects: [], input: '', nested: [], pipedFrom: this.piped, expect: null };
    return this.command;
  }

  private add(value: string, quoted: boolean): void {
    this.ensure();
    if (this.word === null) this.quoting = quoted ? 'all' : 'none';
    else if (quoted ? this.quoting === 'none' : this.quoting === 'all') this.quoting = 'part';
    this.word = (this.word ?? '') + value;
  }

  private space(): void {
    this.endWord();
    this.index += 1;
  }

  private escape(): void {
    const next = this.text[this.index + 1];
    if (next === '\n') {
      this.index += 2;
      return;
    }
    this.add(next ?? '', true);
    this.index += 2;
  }

  private backtick(quoted: boolean): void {
    let end = this.index + 1;
    while (end < this.text.length && this.text[end] !== '`') end += this.text[end] === '\\' ? 2 : 1;
    if (end >= this.text.length) this.incomplete = true;
    this.ensure().nested.push(this.text.slice(this.index + 1, end).replace(/\\([`\\$])/g, '$1'));
    this.add(UNKNOWN, quoted);
    this.index = end + 1;
  }

  private singleQuote(): void {
    const [value, end, closed] = readSingleQuoted(this.text, this.index + 1);
    if (!closed) this.incomplete = true;
    this.add(value, true);
    this.index = end;
  }

  private doubleQuote(): void {
    this.add('', true);
    this.index += 1;
    while (this.index < this.text.length && this.text[this.index] !== '"') this.doubleQuoted(this.text[this.index]!);
    if (this.index >= this.text.length) this.incomplete = true;
    this.index += 1;
  }

  private doubleQuoted(char: string): void {
    if (char === '\\') {
      const next = this.text[this.index + 1] ?? '';
      if (next !== '\n') this.add('$`"\\'.includes(next) ? next : `\\${next}`, true);
      this.index += 2;
    } else if (char === '$') {
      const [value, end] = this.dollar(this.index);
      this.add(value, true);
      this.index = end;
    } else if (char === '`') this.backtick(true);
    else {
      this.add(char, true);
      this.index += 1;
    }
  }

  private dollarWord(): void {
    const next = this.text[this.index + 1];
    if (next === "'") {
      const [value, end] = readAnsiQuoted(this.text, this.index + 2);
      this.add(value, true);
      this.index = end;
      return;
    }
    if (next === '"') {
      this.index += 1;
      return;
    }
    const [value, end] = this.dollar(this.index);
    // An unquoted expansion is split on spaces by the shell.
    value.split(' ').forEach((piece, at) => {
      if (at > 0) this.endWord();
      if (piece) this.add(piece, false);
    });
    this.index = end;
  }

  /** The value of the `$…` expansion at `at`, and the index after it. */
  private dollar(at: number): [value: string, end: number] {
    const next = this.text[at + 1];
    if (next === '(' && this.text[at + 2] === '(') return [UNKNOWN, readBalanced(this.text, at + 2, '(', ')')[1]];
    if (next === '(') return this.commandSubstitution(at + 2);
    if (next === '{') return this.braceParameter(at + 2);
    const name = /^(\w+|[@*#?!$-])/.exec(this.text.slice(at + 1, at + 128));
    if (!name) return ['$', at + 1];
    return [this.variable(name[1]!), at + 1 + name[1]!.length];
  }

  private commandSubstitution(start: number): [value: string, end: number] {
    const [inner, end, closed] = readBalanced(this.text, start, '(', ')');
    if (!closed) this.incomplete = true;
    this.ensure().nested.push(inner);
    const literal = ECHO_LITERAL.exec(inner);
    return [literal ? literal[2]!.trim() : UNKNOWN, end];
  }

  private braceParameter(start: number): [value: string, end: number] {
    const [inner, end, closed] = readBalanced(this.text, start, '{', '}');
    if (!closed) this.incomplete = true;
    if (/\$\(|`/.test(inner)) this.ensure().nested.push(inner);
    const plain = /^(\w+)$/.exec(inner);
    if (plain) return [this.variable(plain[1]!), end];
    const cut = /^(\w+)(##?|%%?)((?:[\w.:@,/|-]|\*)+)$/.exec(inner);
    if (cut) return [trimValue(this.variable(cut[1]!), cut[2]!, cut[3]!), end];
    // `${name:-word}` and friends: the variable's value when known, never the guessed default.
    const fallback = /^(\w+):?([-=?+])/.exec(inner);
    return [fallback && fallback[2] !== '+' ? this.variable(fallback[1]!) : UNKNOWN, end];
  }

  private variable(name: string): string {
    return Object.hasOwn(this.env, name) ? this.env[name]! : UNKNOWN;
  }

  private comment(): void {
    const end = this.text.indexOf('\n', this.index);
    this.index = end < 0 ? this.text.length : end;
  }

  private startsArithmetic(): boolean {
    return this.word === null && (!this.command || this.command.words.every((item) => ARITHMETIC_PREFIX.has(item)));
  }

  private arithmetic(): void {
    const [inner, end] = readBalanced(this.text, this.index + 1, '(', ')');
    if (/\$\(|`/.test(inner)) this.ensure().nested.push(inner);
    this.index = end;
  }

  private processSubstitution(): void {
    const [inner, end, closed] = readBalanced(this.text, this.index + 2, '(', ')');
    if (!closed) this.incomplete = true;
    this.ensure().nested.push(inner);
    this.add(UNKNOWN, false);
    this.index = end;
  }

  private redirect(): void {
    // A file descriptor number right before the operator (`2>`) is not a word.
    if (this.word !== null && /^\d+$/.test(this.word)) this.word = null;
    this.endWord();
    const operator = REDIRECT_OPERATOR.exec(this.text.slice(this.index, this.index + 4))![0];
    this.ensure().expect = REDIRECT_KINDS[operator] ?? 'write';
    this.index += operator.length;
  }

  private control(char: string): void {
    const next = this.text[this.index + 1];
    const double = (char === '|' || char === '&') && next === char;
    const previous = this.endCommand();
    const pipe = char === '|' && !double;
    this.piped = pipe ? previous : null;
    this.index += double || (pipe && next === '&') ? 2 : 1;
    if (char === '\n' && this.pending.length > 0) this.readHeredocs();
  }

  private readHeredocs(): void {
    for (const doc of this.pending.splice(0)) {
      const lines: string[] = [];
      let closed = false;
      while (this.index < this.text.length && !closed) {
        const lineEnd = this.text.indexOf('\n', this.index) < 0 ? this.text.length : this.text.indexOf('\n', this.index);
        const line = this.text.slice(this.index, lineEnd);
        this.index = Math.min(lineEnd + 1, this.text.length);
        closed = (doc.strip ? line.replace(/^\t+/, '') : line).trimEnd() === doc.tag;
        if (!closed) lines.push(line);
      }
      if (!closed) this.incomplete = true;
      const body = lines.join('\n');
      doc.command.input += `${body}\n`;
      if (!doc.quoted) for (const match of body.matchAll(BODY_SUBSTITUTION)) doc.command.nested.push((match[1] ?? match[2])!);
    }
  }

  private endWord(): void {
    if (this.word === null) return;
    const command = this.ensure();
    const word = this.word;
    const quoting = this.quoting;
    this.word = null;
    this.quoting = 'none';
    if (command.expect) this.redirectTarget(command, word, quoting);
    else if (!this.assignment(command, word, quoting)) this.pushWord(command, word, quoting);
  }

  private redirectTarget(command: Draft, word: string, quoting: Quoting): void {
    const kind = command.expect!;
    command.expect = null;
    if (kind === 'heredoc' || kind === 'heredoc-') this.pending.push({ command, tag: word, strip: kind === 'heredoc-', quoted: quoting !== 'none' });
    else if (kind === 'herestring') command.input += `${word}\n`;
    else command.redirects.push({ kind, target: word });
  }

  private assignment(command: Draft, word: string, quoting: Quoting): boolean {
    if (quoting === 'all') return false;
    const match = /^(\w+)(\+?)=([\s\S]*)$/.exec(word);
    if (!match || !command.words.every((item) => COMMAND_PREFIX.has(item))) return false;
    const [, name, append, value] = match as unknown as [string, string, string, string];
    this.env[name] = append ? `${this.env[name] ?? ''}${value}` : value;
    return true;
  }

  private pushWord(command: Draft, word: string, quoting: Quoting): void {
    command.words.push(...(quoting === 'none' ? expandBraces(word) : [word]));
    const declared = DECLARATIONS.has(command.words[0]!) ? /^(\w+)=([\s\S]*)$/.exec(word) : null;
    if (declared) this.env[declared[1]!] = declared[2]!;
  }

  private endCommand(): ShellCommand | null {
    this.endWord();
    const command = this.command;
    this.command = null;
    if (!command || !hasContent(command)) return null;
    this.trackVariables(command.words);
    this.commands.push(command);
    return command;
  }

  /** Variables whose value a command sets in a way this parser cannot follow become unknown. */
  private trackVariables(words: readonly string[]): void {
    const at = COMMAND_PREFIX.has(words[0]!) ? 1 : 0;
    const program = words[at] ?? '';
    if ((program === 'for' || program === 'select') && words.length > at + 1) this.loopVariable(words, at);
    else if (READERS.has(program)) for (const name of words.slice(at + 1)) this.forget(name);
    else if (program === 'printf' && words[at + 1] === '-v') this.forget(words[at + 2] ?? '');
    else if (DIRECTORY_CHANGES.has(program)) this.env.PWD = UNKNOWN;
  }

  private loopVariable(words: readonly string[], at: number): void {
    const name = words[at + 1]!;
    if (words[at + 2] !== 'in') {
      this.forget(name);
      return;
    }
    const items = words.slice(at + 3);
    this.loops.push(items.length);
    this.env[name] = items[Math.min(this.pick, items.length - 1)] ?? UNKNOWN;
  }

  private forget(name: string): void {
    if (/^\w+$/.test(name)) this.env[name] = UNKNOWN;
  }
}

/**
 * Splits a shell text into simple commands without running anything. `env` holds the variables known
 * before it runs and is updated by its assignments. `pick` chooses which value of each `for … in` list
 * the loop variable takes (the last one when the list is shorter).
 */
export function parseShell(text: string, env: Record<string, string> = {}, pick = 0): ParsedShell {
  return new ShellParser(text, env, pick).parse();
}

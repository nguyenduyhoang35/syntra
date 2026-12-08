/** Marks a part of a word whose value cannot be known without running the shell (an unset variable, a command's output). */
export const UNKNOWN = '\u0000';

/** Text of a single-quoted string starting after the opening quote, and the index after the closing one. */
export function readSingleQuoted(text: string, start: number): [value: string, end: number, closed: boolean] {
  const end = text.indexOf("'", start);
  return end < 0 ? [text.slice(start), text.length, false] : [text.slice(start, end), end + 1, true];
}

const ANSI_ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', a: '', b: '', e: '\u001b' };
const NUMERIC_ESCAPE = /^\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|([0-7]{1,3}))/;

/** `$'…'` (ANSI-C quoting) starting after the opening quote: the decoded value and the index after the closing quote. */
export function readAnsiQuoted(text: string, start: number): [value: string, end: number] {
  let value = '';
  let index = start;
  while (index < text.length && text[index] !== "'") {
    if (text[index] !== '\\') {
      value += text[index];
      index += 1;
      continue;
    }
    const numeric = NUMERIC_ESCAPE.exec(text.slice(index, index + 6));
    if (numeric) {
      const octal = numeric[3];
      value += String.fromCharCode(octal ? parseInt(octal, 8) : parseInt((numeric[1] ?? numeric[2])!, 16));
      index += numeric[0].length;
      continue;
    }
    const next = text[index + 1] ?? '';
    value += ANSI_ESCAPES[next] ?? next;
    index += 2;
  }
  return [value, index + 1];
}

/** Skips the body of a here-document that starts at `start`; returns the index after its delimiter line. */
export function skipHeredoc(text: string, start: number, tag: string, strip: boolean): number {
  let index = start;
  while (index < text.length) {
    const lineEnd = text.indexOf('\n', index) < 0 ? text.length : text.indexOf('\n', index);
    const line = text.slice(index, lineEnd);
    index = Math.min(lineEnd + 1, text.length);
    if ((strip ? line.replace(/^\t+/, '') : line).trimEnd() === tag) break;
  }
  return index;
}

const HEREDOC_START = /^<<(-?)[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|\\?([\w.-]+))/;

/** Skips a double-quoted string inside `$(…)`, starting at its opening quote. */
function skipDoubleQuoted(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length && text[index] !== '"') index += text[index] === '\\' ? 2 : 1;
  return index + 1;
}

/** Index after a backslash escape, quoted string or comment starting at `index`, or -1 when none starts there. */
function skipInert(text: string, index: number, open: '(' | '{'): number {
  const char = text[index];
  if (char === '\\') return index + 2;
  if (char === '"') return skipDoubleQuoted(text, index);
  if (open === '{') return -1;
  if (char === "'") return readSingleQuoted(text, index + 1)[1];
  if (char !== '#' || !/\s/.test(text[index - 1]!)) return -1;
  const end = text.indexOf('\n', index);
  return end < 0 ? text.length : end;
}

function heredocAt(text: string, index: number): RegExpExecArray | null {
  if (text[index] !== '<' || text[index + 1] !== '<' || text[index + 2] === '<') return null;
  return HEREDOC_START.exec(text.slice(index, index + 200));
}

/**
 * Reads up to the bracket that closes `$(` or `${` (quotes, comments and here-documents inside are
 * respected). Returns the inner text, the index after the closing bracket and whether it was closed.
 */
export function readBalanced(text: string, start: number, open: '(' | '{', close: ')' | '}'): [inner: string, end: number, closed: boolean] {
  let depth = 1;
  let index = start;
  const heredocs: Array<{ tag: string; strip: boolean }> = [];
  while (index < text.length) {
    const char = text[index]!;
    const skipped = skipInert(text, index, open);
    const doc = open === '(' ? heredocAt(text, index) : null;
    if (skipped >= 0) index = skipped;
    else if (doc) {
      heredocs.push({ tag: (doc[2] ?? doc[3] ?? doc[4])!, strip: doc[1] === '-' });
      index += doc[0].length;
    } else if (char === '\n' && heredocs.length > 0) {
      index = heredocs.splice(0).reduce((at, item) => skipHeredoc(text, at, item.tag, item.strip), index + 1);
    } else {
      if (char === open) depth += 1;
      if (char === close && (depth -= 1) === 0) return [text.slice(start, index), index + 1, true];
      index += 1;
    }
  }
  return [text.slice(start), text.length, false];
}

const MAX_BRACE_WORDS = 256;
const BRACE_LIST = /^(.*?)(?<!\$)\{([^{}]*,[^{}]*)\}(.*)$/s;

/** Expands `{a,b}` lists in an unquoted word; `{1..9}` stays as written. Too many words give one unknown word. */
export function expandBraces(word: string): string[] {
  let words = [word];
  for (;;) {
    const next = words.flatMap((item) => {
      const match = BRACE_LIST.exec(item);
      return match ? match[2]!.split(',').map((part) => `${match[1]}${part}${match[3]}`) : [item];
    });
    if (next.length > MAX_BRACE_WORDS) return [UNKNOWN];
    if (next.length === words.length && next.every((item, at) => item === words[at])) return words;
    words = next;
  }
}

/** `${name#pattern}` and friends, for patterns of literal characters and `*`. */
export function trimValue(value: string, operator: string, pattern: string): string {
  if (value.includes(UNKNOWN)) return UNKNOWN;
  const body = pattern.replace(/[.\\+?^${}()|[\]]/g, '\\$&').replaceAll('*', '[\\s\\S]*');
  const fromStart = operator.startsWith('#');
  const test = new RegExp(`^(?:${body})$`);
  const sizes = Array.from({ length: value.length + 1 }, (_, size) => size);
  if (operator.length === 2) sizes.reverse();
  for (const size of sizes) {
    const part = fromStart ? value.slice(0, size) : value.slice(value.length - size);
    if (test.test(part)) return fromStart ? value.slice(size) : value.slice(0, value.length - size);
  }
  return value;
}

import { describe, expect, it } from 'vitest';
import { parseShell } from '../../../../src/core/policy/shell-parser';
import { UNKNOWN, expandBraces, readAnsiQuoted, readBalanced, readSingleQuoted, trimValue } from '../../../../src/core/policy/shell-text';

const words = (text: string, env: Record<string, string> = {}) => parseShell(text, env).commands.map((command) => command.words);
const U = UNKNOWN;

describe('shell text helpers', () => {
  it('should read single-quoted text, closed or not', () => {
    expect(readSingleQuoted("abc'd", 0)).toEqual(['abc', 4, true]);
    expect(readSingleQuoted('abc', 0)).toEqual(['abc', 3, false]);
  });

  it('should decode ANSI-C quoting', () => {
    expect(readAnsiQuoted("a\\nb\\x41\\u0042\\103\\q\\'c'", 0)[0]).toBe("a\nbABCq'c");
    expect(readAnsiQuoted('end\\', 0)[0]).toBe('end');
  });

  it('should find the bracket that closes $( or ${', () => {
    expect(readBalanced('echo (a) ")" \')\' \\) x) rest', 0, '(', ')')).toEqual(['echo (a) ")" \')\' \\) x', 22, true]);
    expect(readBalanced('echo "a\\"b" # ) comment\n)', 0, '(', ')')[2]).toBe(true);
    expect(readBalanced('cat # last', 0, '(', ')')).toEqual(['cat # last', 10, false]);
    expect(readBalanced("cat <<'EOF'\n)\nEOF\n) x", 0, '(', ')')[0]).toBe("cat <<'EOF'\n)\nEOF\n");
    expect(readBalanced('cat <<-"E"\n\t)\n\tE\n)', 0, '(', ')')[2]).toBe(true);
    expect(readBalanced('cat <<\\E\n)\nE\n)', 0, '(', ')')[2]).toBe(true);
    expect(readBalanced('cat <<E\n)', 0, '(', ')')[2]).toBe(false);
    expect(readBalanced('cat <<< x)', 0, '(', ')')[0]).toBe('cat <<< x');
    expect(readBalanced("x:-'a}'}", 0, '{', '}')[0]).toBe("x:-'a");
  });

  it('should expand brace lists and cap the number of words', () => {
    expect(expandBraces('a{b,c}{1,2}')).toEqual(['ab1', 'ab2', 'ac1', 'ac2']);
    expect(expandBraces('{1..3}')).toEqual(['{1..3}']);
    expect(expandBraces('${x,y}')).toEqual(['${x,y}']);
    expect(expandBraces('{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}')).toEqual([UNKNOWN]);
  });

  it('should trim parameter values like ${x#p}', () => {
    expect(trimValue('a/b/c', '#', '*/')).toBe('b/c');
    expect(trimValue('a/b/c', '##', '*/')).toBe('c');
    expect(trimValue('a/b/c', '%', '/*')).toBe('a/b');
    expect(trimValue('a/b/c', '%%', '/*')).toBe('a');
    expect(trimValue('abc', '#', 'x')).toBe('abc');
    expect(trimValue(`a${U}`, '#', 'a')).toBe(U);
  });
});

describe('parseShell', () => {
  it('should split commands on control operators and keep quoted words whole', () => {
    expect(words('a "b c" d; e && f || g | h & i\nj')).toEqual([['a', 'b c', 'd'], ['e'], ['f'], ['g'], ['h'], ['i'], ['j']]);
    expect(parseShell('a | b').commands[1]?.pipedFrom?.words).toEqual(['a']);
    expect(parseShell('a |& b').commands[1]?.pipedFrom?.words).toEqual(['a']);
  });

  it('should apply escapes, line continuations and comments', () => {
    expect(words('r\\m -\\rf x\\\n y # comment')).toEqual([['rm', '-rf', 'x', 'y']]);
    expect(words('echo "a\\"b\\$c\\d\\\nz"')).toEqual([['echo', 'a"b$c\\dz']]);
    expect(words('echo x # tail')).toEqual([['echo', 'x']]);
    expect(words('echo a\\')).toEqual([['echo', 'a']]);
    expect(words('echo "a\\')).toEqual([['echo', 'a']]);
    expect(words("echo $'a\\tb' $\"c\"")).toEqual([['echo', 'a\tb', 'c']]);
  });

  it('should record command substitutions and replace their value with UNKNOWN', () => {
    const [command] = parseShell('echo $(git status) `ls \\`pwd\\`` "$(rm -rf x)" "`id`"').commands;
    expect(command?.words).toEqual(['echo', U, U, U, U]);
    expect(command?.nested).toEqual(['git status', 'ls `pwd`', 'rm -rf x', 'id']);
    expect(words("x $(echo 'main') $(printf -n dev)")).toEqual([['x', 'main', 'dev']]);
  });

  it('should expand known variables and keep unknown ones as UNKNOWN', () => {
    expect(words('A="x y"; echo $A ${A} "$A"; B=; echo $B')).toEqual([['echo', 'x', 'y', 'x', 'y', 'x y'], ['echo']]);
    expect(words('echo $HOME $1 $ ${#HOME} $((1 + 2))', { HOME: '/h' })).toEqual([['echo', '/h', U, '$', U, U]]);
    expect(words('P=a/b/c; echo ${P##*/} ${P:-z} ${Q:-z} ${P:+z}')).toEqual([['echo', 'c', 'a/b/c', U, U]]);
    expect(words('X=a; X+=b; Y+=c; echo $X $Y')).toEqual([['echo', 'ab', 'c']]);
    expect(words('export E=1 F; echo $E')).toEqual([['export', 'E=1', 'F'], ['echo', '1']]);
    expect(words('"V=1" cmd')).toEqual([['V=1', 'cmd']]);
    expect(parseShell('echo ${X:-$(rm -rf y)}').commands[0]?.nested).toEqual(['X:-$(rm -rf y)']);
  });

  it('should forget variables set by read, printf -v, loops without a list and cd', () => {
    const env = { R: 'r', P: 'p', L: 'l', PWD: '/w' };
    expect(words('read -r R; printf -v P x; for L; do :; done; cd x; echo $R $P $L $PWD', env).at(-1)).toEqual(['echo', U, U, U, U]);
    expect(words('while read R; do echo $R; done', { R: 'r' })[1]).toEqual(['do', 'echo', U]);
    expect(words('printf -v')).toEqual([['printf', '-v']]);
  });

  it('should give a for-loop variable the picked value', () => {
    const text = 'for b in dev main; do git push origin $b; done';
    expect(parseShell(text).loops).toEqual([2]);
    expect(parseShell(text, {}, 1).commands[1]?.words).toEqual(['do', 'git', 'push', 'origin', 'main']);
    expect(parseShell(text, {}, 5).commands[1]?.words.at(-1)).toBe('main');
    expect(parseShell(text, {}, -1).commands[1]?.words.at(-1)).toBe(U);
    expect(parseShell('select x in; do echo $x; done').commands[1]?.words).toEqual(['do', 'echo', U]);
  });

  it('should read here-documents and here-strings as input', () => {
    const [cat] = parseShell("cat <<EOF\nhello $(id)\n`whoami`\nEOF\ncat <<-'X'\n\tbody $(no)\n\tX\nbash <<< 'rm -rf x'").commands;
    expect(cat?.input).toBe('hello $(id)\n`whoami`\n');
    expect(cat?.nested).toEqual(['id', 'whoami']);
    const commands = parseShell("cat <<-'X'\n\tbody $(no)\n\tX\nbash <<< 'rm -rf x'").commands;
    expect(commands[0]?.nested).toEqual([]);
    expect(commands[1]?.input).toBe('rm -rf x\n');
    expect(parseShell('cat <<EOF\nnever closed').incomplete).toBe(true);
    expect(parseShell('cat <<EOF').incomplete).toBe(true);
  });

  it('should record redirects and drop file descriptor numbers', () => {
    const [command] = parseShell('cmd 2>&1 > out.txt < in.txt >> log &> all').commands;
    expect(command?.words).toEqual(['cmd']);
    expect(command?.redirects).toEqual([
      { kind: 'dup', target: '1' },
      { kind: 'write', target: 'out.txt' },
      { kind: 'read', target: 'in.txt' },
      { kind: 'write', target: 'log' },
      { kind: 'write', target: 'all' },
    ]);
  });

  it('should record process substitution and skip arithmetic commands', () => {
    expect(parseShell('diff <(ls a) >(cat)').commands[0]).toMatchObject({ words: ['diff', U, U], nested: ['ls a', 'cat'] });
    expect(words('(( i++ )); if ((i > 1)); then echo; fi')).toEqual([['if'], ['then', 'echo'], ['fi']]);
    expect(parseShell('(( $(rm -rf x) ))').commands[0]?.nested).toEqual(['( $(rm -rf x) )']);
    expect(words('(cd a && ls)')).toEqual([['cd', 'a'], ['ls']]);
  });

  it('should report unclosed quotes and brackets', () => {
    for (const text of ['echo "a', "echo 'a", 'echo `a', 'echo $(a', 'echo ${a', 'cat <(ls']) expect(parseShell(text).incomplete).toBe(true);
    expect(parseShell('echo ok').incomplete).toBe(false);
  });
});

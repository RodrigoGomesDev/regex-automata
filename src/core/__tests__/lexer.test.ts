import { describe, expect, it } from 'vitest';
import { CharSet, CLASSES } from '../charset';
import { RegexSyntaxError } from '../errors';
import { tokenize, type Token } from '../lexer';

const kinds = (pattern: string) => tokenize(pattern).map((t) => t.kind);

function atomSet(pattern: string): CharSet {
  const tok = tokenize(pattern)[0];
  if (tok.kind !== 'atom') throw new Error(`expected atom, got ${tok.kind}`);
  return tok.set;
}

function syntaxError(pattern: string): RegexSyntaxError {
  try {
    tokenize(pattern);
  } catch (e) {
    if (e instanceof RegexSyntaxError) return e;
    throw e;
  }
  throw new Error(`expected ${pattern} to fail`);
}

describe('tokenize', () => {
  it('emits structural tokens and a trailing eof', () => {
    expect(kinds('^a|(b)$')).toEqual([
      'anchor',
      'atom',
      'alt',
      'groupOpen',
      'atom',
      'groupClose',
      'anchor',
      'eof',
    ]);
  });

  it('records spans for each token', () => {
    const [a, q] = tokenize('a{2,5}') as Token[];
    expect([a.start, a.end]).toEqual([0, 1]);
    expect([q.start, q.end]).toEqual([1, 6]);
  });

  it('lexes simple quantifiers', () => {
    const qs = tokenize('a*b+c?').filter((t) => t.kind === 'quantifier');
    expect(qs.map((q) => (q.kind === 'quantifier' ? [q.min, q.max] : null))).toEqual([
      [0, null],
      [1, null],
      [0, 1],
    ]);
  });

  it.each([
    ['a{3}', 3, 3],
    ['a{2,}', 2, null],
    ['a{0,4}', 0, 4],
  ])('lexes brace quantifier %s', (pattern, min, max) => {
    const q = tokenize(pattern)[1];
    expect(q).toMatchObject({ kind: 'quantifier', min, max });
  });

  it('distinguishes capturing, non-capturing and named groups', () => {
    const groups = tokenize('(a)(?:b)(?<year>c)').filter((t) => t.kind === 'groupOpen');
    expect(groups).toMatchObject([
      { capturing: true },
      { capturing: false },
      { capturing: true, name: 'year' },
    ]);
  });

  it('resolves class escapes', () => {
    expect(atomSet('\\d').equals(CLASSES.digit)).toBe(true);
    expect(atomSet('\\W').equals(CLASSES.word.complement())).toBe(true);
    expect(atomSet('\\S').equals(CLASSES.space.complement())).toBe(true);
    expect(atomSet('.').equals(CLASSES.dot)).toBe(true);
  });

  it('resolves character escapes', () => {
    expect(atomSet('\\n').min).toBe(10);
    expect(atomSet('\\t').min).toBe(9);
    expect(atomSet('\\x41').min).toBe(0x41);
    expect(atomSet('\\u00e9').min).toBe(0xe9);
    expect(atomSet('\\cJ').min).toBe(10);
    expect(atomSet('\\0').min).toBe(0);
    expect(atomSet('\\.').min).toBe(46);
    expect(atomSet('\\\\').min).toBe(92);
  });

  it('treats lone closing brackets and braces as literals', () => {
    expect(atomSet(']').min).toBe(93);
    expect(atomSet('}').min).toBe(125);
  });

  describe('character classes', () => {
    it('lexes ranges and single members', () => {
      const set = atomSet('[a-c_0-1]');
      expect(set.ranges).toEqual([
        [48, 49],
        [95, 95],
        [97, 99],
      ]);
    });

    it('lexes negated classes', () => {
      const set = atomSet('[^a]');
      expect(set.has(97)).toBe(false);
      expect(set.has(98)).toBe(true);
      expect(set.has(10)).toBe(true);
    });

    it('treats leading and trailing hyphens as literals', () => {
      expect(atomSet('[-a]').has(45)).toBe(true);
      expect(atomSet('[a-]').has(45)).toBe(true);
    });

    it('allows class escapes and \\b (backspace) inside brackets', () => {
      const set = atomSet('[\\d\\s\\b]');
      expect(set.has(48)).toBe(true);
      expect(set.has(32)).toBe(true);
      expect(set.has(8)).toBe(true);
    });

    it('supports the empty class and its negation', () => {
      expect(atomSet('[]').isEmpty).toBe(true);
      expect(atomSet('[^]').isAll).toBe(true);
    });
  });

  describe('errors', () => {
    it.each([
      ['a\\', 'Pattern may not end with a backslash', 1],
      ['[abc', 'Unterminated character class', 0],
      ['[z-a]', 'Range out of order in character class', 1],
      ['[\\d-z]', 'Invalid range in character class (a class escape cannot be a range bound)', 1],
      ['a{', "Incomplete quantifier (escape '{' as '\\{' to match it literally)", 1],
      ['a{,3}', "Incomplete quantifier (escape '{' as '\\{' to match it literally)", 1],
      ['a{5,2}', 'Numbers out of order in {} quantifier', 1],
      ['a{1001}', 'Repetition count exceeds the limit of 1000', 1],
      ['a*?', 'Lazy quantifiers are not supported (DFA matching is always greedy/longest)', 2],
      ['(?=a)', 'Lookaround assertions are not supported', 0],
      ['(?<!a)', 'Lookaround assertions are not supported', 0],
      ['(?x)', 'Invalid group', 0],
      ['(a)\\1', 'Backreferences are not supported', 3],
      ['\\k<a>', 'Backreferences are not supported', 0],
      ['\\bword', 'Word boundary assertions (\\b, \\B) are not supported', 0],
      ['\\B', 'Word boundary assertions (\\b, \\B) are not supported', 0],
      ['\\p{L}', 'Unicode property escapes are not supported', 0],
      ['\\q', "Unknown escape '\\q'", 0],
      ['\\x4', 'Invalid hexadecimal escape (expected \\x followed by 2 hex digits)', 0],
      ['\\u12G4', 'Invalid Unicode escape (expected \\u followed by 4 hex digits)', 0],
      ['\\c1', 'Invalid control escape (expected \\c followed by a letter)', 0],
      ['\\01', 'Octal escapes are not supported', 0],
    ])('rejects %s', (pattern, reason, position) => {
      const err = syntaxError(pattern);
      expect(err.reason).toBe(reason);
      expect(err.position).toBe(position);
      expect(err.message).toBe(`${reason} at position ${position}`);
    });
  });
});

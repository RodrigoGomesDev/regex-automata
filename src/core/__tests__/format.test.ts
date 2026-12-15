import { describe, expect, it } from 'vitest';
import { CharSet, CLASSES } from '../charset';
import { compile } from '../compile';
import { dfaGraphEdges, formatCharSet, formatCodeUnit, formatNfaLabel, nfaGraphEdges } from '../format';

describe('formatCharSet', () => {
  it.each([
    [CharSet.of('a'), 'a'],
    [CharSet.range('a', 'z'), '[a-z]'],
    [CharSet.fromRanges([[97, 98]]), '[ab]'],
    [CharSet.of('a').complement(), '[^a]'],
    [CharSet.union(CharSet.of('"'), CharSet.of('\\')).complement(), '[^"\\\\]'],
    [CLASSES.digit, '\\d'],
    [CLASSES.word, '\\w'],
    [CLASSES.space.complement(), '\\S'],
    [CLASSES.dot, '.'],
    [CharSet.ALL, 'any'],
    [CharSet.EMPTY, '∅'],
    [CharSet.union(CharSet.range('a', 'f'), CharSet.range('0', '9')), '[0-9a-f]'],
    [CharSet.fromRanges([[45, 45], [93, 93]]), '[\\-\\]]'],
  ])('formats %s', (set, expected) => {
    expect(formatCharSet(set)).toBe(expected);
  });

  it('escapes invisible characters', () => {
    expect(formatCodeUnit(10)).toBe('\\n');
    expect(formatCodeUnit(32)).toBe('␣');
    expect(formatCodeUnit(1)).toBe('\\x01');
    expect(formatCodeUnit(0x2028)).toBe('\\u2028');
    expect(formatCodeUnit(0xe9)).toBe('é');
  });
});

describe('graph edges', () => {
  it('labels NFA edges with ε, sets and anchors', () => {
    const labels = nfaGraphEdges(compile('^a*$').nfa).map((e) => e.label);
    expect(labels).toContain('ε');
    expect(labels).toContain('^');
    expect(labels).toContain('$');
    expect(labels).toContain('a');
    expect(formatNfaLabel({ kind: 'epsilon' })).toBe('ε');
  });

  it('merges DFA transitions to the same target into one labeled edge', () => {
    const edges = dfaGraphEdges(compile('[a-c]x|[b-d]y').minDfa);
    const fromStart = edges.filter((e) => e.from === 0).map((e) => e.label);
    expect(fromStart.sort()).toEqual(['[bc]', 'a', 'd'].sort());
  });

  it('collapses character classes into a single loop edge', () => {
    const edges = dfaGraphEdges(compile('\\w+').minDfa);
    expect(edges).toEqual([
      { from: 0, to: 1, label: '\\w' },
      { from: 1, to: 1, label: '\\w' },
    ]);
  });
});

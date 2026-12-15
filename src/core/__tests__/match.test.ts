import { describe, expect, it } from 'vitest';
import { compile, Regex } from '../compile';
import { DEAD } from '../dfa';
import { fullMatch, longestMatchAt, simulateNfa, traceDfa } from '../match';

const spans = (pattern: string, input: string) => new Regex(pattern).findAll(input).map((m) => [m.start, m.end]);

describe('full match', () => {
  it.each([
    ['(a|b)*abb', ['abb', 'aabb', 'babb', 'abababb'], ['', 'ab', 'abba', 'abbc']],
    ['a{2,3}', ['aa', 'aaa'], ['a', 'aaaa']],
    ['a{2,}', ['aa', 'aaaaaa'], ['a', '']],
    ['colou?r', ['color', 'colour'], ['colouur']],
    ['#[0-9a-fA-F]{6}', ['#1a2B3c'], ['#1a2b3', '#1a2b3g', '1a2b3c4']],
    ['\\d+(\\.\\d+)?', ['3', '3.14'], ['3.', '.5', 'pi']],
    ['[^aeiou]+', ['xyz', 'rhythm'], ['axe', '']],
    ['a.c', ['abc', 'a-c'], ['a\nc', 'ac']],
    ['\\w+\\s\\w+', ['hello world', 'a\tb'], ['helloworld']],
    ['', [''], ['a']],
    ['a|', ['a', ''], ['aa']],
    ['[]', [], ['', 'a']],
    ['(?:ab|cd)*', ['', 'ab', 'abcdab'], ['abc']],
  ])('%s', (pattern, accepted, rejected) => {
    const re = new Regex(pattern);
    for (const s of accepted) expect(re.matches(s), `${pattern} should match ${JSON.stringify(s)}`).toBe(true);
    for (const s of rejected) expect(re.matches(s), `${pattern} should reject ${JSON.stringify(s)}`).toBe(false);
  });

  it('agrees between the DFA and the minimized DFA', () => {
    const c = compile('(a|ab)(c|bcd)(d*)');
    for (const s of ['abcd', 'acd', 'abcdd', 'ab', 'abd']) {
      expect(fullMatch(c.dfa, s)).toBe(fullMatch(c.minDfa, s));
    }
  });

  it('rejects characters outside every symbol class', () => {
    expect(new Regex('[a-c]+').matches('abz')).toBe(false);
  });

  it('handles anchors inside the pattern', () => {
    expect(new Regex('^abc$').matches('abc')).toBe(true);
    expect(new Regex('a^b').matches('ab')).toBe(false);
    expect(new Regex('a$|b').matches('a')).toBe(true);
    expect(new Regex('(^a|b)+').matches('ab')).toBe(true);
    expect(new Regex('(^a|b)+').matches('ba')).toBe(false);
  });
});

describe('search', () => {
  it('finds all non-overlapping leftmost-longest matches', () => {
    expect(spans('\\d+', 'a1b22c333')).toEqual([
      [1, 2],
      [3, 5],
      [6, 9],
    ]);
  });

  it('prefers the longest alternative (POSIX semantics)', () => {
    expect(new Regex('a|ab').exec('abc')).toMatchObject({ start: 0, end: 2, text: 'ab' });
  });

  it('reports empty matches at every position, like matchAll', () => {
    expect(spans('x*', 'ab')).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    expect(spans('a*', 'aab')).toEqual([...'aab'.matchAll(/a*/g)].map((m) => [m.index, m.index + m[0].length]));
  });

  it('respects ^ and $ while searching', () => {
    expect(spans('^a', 'aaa')).toEqual([[0, 1]]);
    expect(spans('a$', 'aaa')).toEqual([[2, 3]]);
    expect(spans('^ab|c$', 'abcab c')).toEqual([
      [0, 2],
      [6, 7],
    ]);
  });

  it('extracts email-like tokens', () => {
    const matches = new Regex('[\\w.]+@\\w+\\.[a-z]{2,}').findAll('mail ana.lima@site.com or bob@x.io now');
    expect(matches.map((m) => m.text)).toEqual(['ana.lima@site.com', 'bob@x.io']);
  });

  it('returns null / false when nothing matches', () => {
    const re = new Regex('z+');
    expect(re.exec('abc')).toBeNull();
    expect(re.test('abc')).toBe(false);
    expect(re.findAll('abc')).toEqual([]);
  });

  it('exposes the longest match end for a given start', () => {
    const { minDfa } = compile('ab*');
    expect(longestMatchAt(minDfa, 'xabbb', 1)).toBe(5);
    expect(longestMatchAt(minDfa, 'xabbb', 0)).toBe(-1);
  });

  it('exposes its source', () => {
    expect(new Regex('a+').source).toBe('a+');
  });
});

describe('traces', () => {
  it('records the DFA state at each position and goes DEAD when stuck', () => {
    const { minDfa } = compile('ab');
    const trace = traceDfa(minDfa, 'axb');
    expect(trace.states).toHaveLength(4);
    expect(trace.states[0]).toBe(minDfa.start);
    expect(trace.states[2]).toBe(DEAD);
    expect(trace.states[3]).toBe(DEAD);
    expect(trace.accepted).toBe(false);
    expect(traceDfa(minDfa, 'ab').accepted).toBe(true);
  });

  it('records the active NFA set at each position', () => {
    const { nfa } = compile('a*b');
    const trace = simulateNfa(nfa, 'aab');
    expect(trace.steps.map((s) => s.char)).toEqual([null, 'a', 'a', 'b']);
    expect(trace.steps.map((s) => s.position)).toEqual([0, 1, 2, 3]);
    expect(trace.steps[3].active).toContain(nfa.accept);
    expect(trace.accepted).toBe(true);
  });

  it('empties the NFA active set after an impossible character', () => {
    const trace = simulateNfa(compile('ab').nfa, 'ba');
    expect(trace.steps[1].active).toEqual([]);
    expect(trace.steps[2].active).toEqual([]);
    expect(trace.accepted).toBe(false);
  });

  it('applies $ only at the final NFA step', () => {
    const { nfa } = compile('a$');
    expect(simulateNfa(nfa, 'a').accepted).toBe(true);
    expect(simulateNfa(nfa, 'aa').accepted).toBe(false);
  });

  it('keeps NFA simulation, DFA and minimal DFA in agreement', () => {
    const c = compile('(0|1(01*0)*1)*'); // binary multiples of 3
    for (let n = 0; n < 40; n++) {
      const s = n.toString(2);
      const expected = n % 3 === 0;
      expect(simulateNfa(c.nfa, s).accepted).toBe(expected);
      expect(traceDfa(c.dfa, s).accepted).toBe(expected);
      expect(traceDfa(c.minDfa, s).accepted).toBe(expected);
    }
    expect(c.stats.minDfaStates).toBe(3);
  });
});

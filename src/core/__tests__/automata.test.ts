import { describe, expect, it } from 'vitest';
import { partitionAlphabet } from '../alphabet';
import { CharSet } from '../charset';
import { compile } from '../compile';
import { buildDfa, DEAD, minimizeDfa } from '../dfa';
import { RegexLimitError } from '../errors';
import { buildNfa, epsilonClosure } from '../nfa';
import { parse } from '../parser';

const nfaOf = (p: string) => buildNfa(parse(p));

describe('partitionAlphabet', () => {
  it('splits overlapping sets into disjoint classes', () => {
    const alphabet = partitionAlphabet([CharSet.range('a', 'z'), CharSet.range('m', 'p'), CharSet.of('x')]);
    const labels = alphabet.classes.map((c) => c.key());
    // a-l + q-w + y-z share membership, m-p and x are separate.
    expect(alphabet.classes).toHaveLength(3);
    expect(labels).toContain('109-112');
    expect(labels).toContain('120');
    expect(labels).toContain('97-108,113-119,121-122');
  });

  it('classifies code units, returning -1 outside every set', () => {
    const alphabet = partitionAlphabet([CharSet.range('a', 'c')]);
    expect(alphabet.classify(97)).toBe(0);
    expect(alphabet.classify(99)).toBe(0);
    expect(alphabet.classify(96)).toBe(-1);
    expect(alphabet.classify(100)).toBe(-1);
    expect(alphabet.classify(0xffff)).toBe(-1);
  });

  it('maps an input set back to its classes', () => {
    const az = CharSet.range('a', 'z');
    const alphabet = partitionAlphabet([az, CharSet.of('e')]);
    expect(alphabet.classesOf(az)).toHaveLength(2);
    expect(alphabet.classesOf(CharSet.of('e'))).toHaveLength(1);
  });

  it('keeps [^...] classes compact', () => {
    const alphabet = partitionAlphabet([CharSet.of('"').complement(), CharSet.of('"')]);
    expect(alphabet.classes).toHaveLength(2);
  });

  it('handles an empty list of sets', () => {
    const alphabet = partitionAlphabet([]);
    expect(alphabet.classes).toHaveLength(0);
    expect(alphabet.classify(65)).toBe(-1);
  });
});

describe('Thompson NFA', () => {
  it('builds two states per literal', () => {
    const nfa = nfaOf('a');
    expect(nfa.stateCount).toBe(2);
    expect(nfa.edges).toHaveLength(1);
    expect(nfa.edges[0].label.kind).toBe('set');
  });

  it('has a single start and accept state', () => {
    const nfa = nfaOf('(a|b)*abb');
    expect(nfa.stateCount).toBe(14);
    expect(nfa.out[nfa.accept]).toHaveLength(0);
    expect(nfa.start).not.toBe(nfa.accept);
  });

  it('expands counted repetition', () => {
    expect(nfaOf('a{3}').edges.filter((e) => e.label.kind === 'set')).toHaveLength(3);
    expect(nfaOf('a{2,4}').edges.filter((e) => e.label.kind === 'set')).toHaveLength(4);
    expect(nfaOf('a{2,}').edges.filter((e) => e.label.kind === 'set')).toHaveLength(2);
    expect(nfaOf('a{0}').edges.every((e) => e.label.kind === 'epsilon')).toBe(true);
  });

  it('emits assertion edges for anchors', () => {
    const kinds = nfaOf('^a$')
      .edges.filter((e) => e.label.kind === 'assert')
      .map((e) => (e.label.kind === 'assert' ? e.label.anchor : ''));
    expect(kinds).toEqual(['start', 'end']);
  });

  it('follows assertion edges in the closure only when they hold', () => {
    const nfa = nfaOf('^$');
    expect(epsilonClosure(nfa, [nfa.start], { atStart: false, atEnd: false })).not.toContain(nfa.accept);
    expect(epsilonClosure(nfa, [nfa.start], { atStart: true, atEnd: false })).not.toContain(nfa.accept);
    expect(epsilonClosure(nfa, [nfa.start], { atStart: true, atEnd: true })).toContain(nfa.accept);
  });

  it('refuses to grow past the state limit', () => {
    expect(() => buildNfa(parse('(a{1000}){1000}'))).toThrow(RegexLimitError);
  });
});

describe('subset construction', () => {
  it('produces the textbook DFA size for (a|b)*abb', () => {
    const dfa = buildDfa(nfaOf('(a|b)*abb'));
    expect(dfa.states).toHaveLength(5);
    expect(dfa.states.filter((s) => s.accepting)).toHaveLength(1);
  });

  it('uses one transition per symbol class, not per character', () => {
    const dfa = buildDfa(nfaOf('[a-z]+'));
    expect(dfa.alphabet.classes).toHaveLength(1);
    expect(dfa.transitions.every((row) => row.length === 1)).toBe(true);
  });

  it('separates the anchored start from the search start when ^ is used', () => {
    const dfa = buildDfa(nfaOf('^a'));
    expect(dfa.start).not.toBe(dfa.searchStart);
  });

  it('flags $-only acceptance separately', () => {
    const dfa = buildDfa(nfaOf('a$'));
    const after = dfa.transitions[dfa.start][0];
    expect(dfa.states[after]).toMatchObject({ accepting: false, acceptingAtEnd: true });
  });

  it('detects state explosion', () => {
    expect(() => compile('(a|b)*a(a|b){12}', { maxDfaStates: 1000 })).toThrow(RegexLimitError);
  });
});

describe('minimization', () => {
  it('reduces (a|b)*abb to 4 states', () => {
    expect(compile('(a|b)*abb').stats.minDfaStates).toBe(4);
  });

  it('merges equivalent branches', () => {
    const { stats } = compile('ab|cb|db');
    expect(stats.minDfaStates).toBe(3);
    expect(stats.dfaStates).toBeGreaterThan(3);
  });

  it('is idempotent', () => {
    const { minDfa } = compile('(x|y)*(xy|yx)z?');
    expect(minimizeDfa(minDfa).states).toHaveLength(minDfa.states.length);
  });

  it('numbers the start state 0', () => {
    expect(compile('b*a').minDfa.start).toBe(0);
  });

  it('drops states that can never accept', () => {
    const { minDfa } = compile('^a');
    expect(minDfa.searchStart).toBe(DEAD);
    expect(minDfa.states).toHaveLength(2);
  });

  it('keeps a single non-accepting state for the empty language', () => {
    const { minDfa } = compile('a^');
    expect(minDfa.states).toHaveLength(1);
    expect(minDfa.states[0].accepting).toBe(false);
    expect(minDfa.searchStart).toBe(DEAD);
  });

  it('collapses a* to a single accepting state with a self-loop', () => {
    const { minDfa } = compile('a*');
    expect(minDfa.states).toHaveLength(1);
    expect(minDfa.transitions[0][0]).toBe(0);
  });

  it('records which DFA states were merged', () => {
    const { dfa, minDfa } = compile('ab|cb');
    const merged = minDfa.states.flatMap((s) => s.members).sort((a, b) => a - b);
    expect(merged).toEqual(dfa.states.map((s) => s.id));
  });
});

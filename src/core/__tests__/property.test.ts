/**
 * Property-based tests: random patterns within the supported subset are
 * compiled by the engine and compared against the JavaScript RegExp engine,
 * which serves purely as an oracle here. Generation is seeded so failures are
 * reproducible.
 */
import { describe, expect, it } from 'vitest';
import { compile } from '../compile';
import { findAll, fullMatch, search, simulateNfa } from '../match';
import { minimizeDfa } from '../dfa';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

const ATOMS = ['a', 'b', 'c', '.', '[ab]', '[^a]', '[a-c]', '\\d', '\\w', '\\s', '\\.', '[0-9]', '1', ' '];
const QUANTIFIERS = ['*', '+', '?', '{2}', '{0,2}', '{1,}', '{1,3}'];

function genPattern(rng: Rng, depth: number): string {
  const roll = rng();
  if (depth <= 0 || roll < 0.35) {
    if (rng() < 0.04) return pick(rng, ['^', '$']);
    return pick(rng, ATOMS);
  }
  if (roll < 0.6) {
    const n = int(rng, 2, 3);
    return Array.from({ length: n }, () => genPattern(rng, depth - 1)).join('');
  }
  if (roll < 0.75) {
    const n = int(rng, 2, 3);
    return `(${Array.from({ length: n }, () => genPattern(rng, depth - 1)).join('|')})`;
  }
  const inner = genPattern(rng, depth - 1);
  // Only quantify things that are valid quantifier targets.
  if (inner === '^' || inner === '$') return inner;
  const target = inner.length === 1 || /^\\.$|^\[[^\]]*\]$/.test(inner) ? inner : `(?:${inner})`;
  return target + pick(rng, QUANTIFIERS);
}

function genInput(rng: Rng): string {
  const alphabet = 'abc1 .x\n';
  return Array.from({ length: int(rng, 0, 8) }, () => pick(rng, alphabet.split(''))).join('');
}

const CASES = 400;
const INPUTS_PER_CASE = 25;

describe('engine vs JavaScript RegExp (property-based)', () => {
  it('agrees on full matches for random patterns', () => {
    const rng = mulberry32(0xc0ffee);
    for (let i = 0; i < CASES; i++) {
      const pattern = genPattern(rng, 4);
      const { minDfa } = compile(pattern);
      const oracle = new RegExp(`^(?:${pattern})$`);
      for (let j = 0; j < INPUTS_PER_CASE; j++) {
        const input = genInput(rng);
        expect(fullMatch(minDfa, input), `/${pattern}/ on ${JSON.stringify(input)}`).toBe(oracle.test(input));
      }
    }
  });

  it('agrees on whether any substring matches', () => {
    const rng = mulberry32(42);
    for (let i = 0; i < CASES; i++) {
      const pattern = genPattern(rng, 4);
      const { minDfa } = compile(pattern);
      const oracle = new RegExp(pattern);
      for (let j = 0; j < INPUTS_PER_CASE; j++) {
        const input = genInput(rng);
        expect(search(minDfa, input) !== null, `/${pattern}/ on ${JSON.stringify(input)}`).toBe(oracle.test(input));
      }
    }
  });

  it('finds matches at the same leftmost position, each a valid match', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < CASES; i++) {
      const pattern = genPattern(rng, 3);
      if (pattern.includes('^') || pattern.includes('$')) continue;
      const { minDfa } = compile(pattern);
      const oracle = new RegExp(pattern);
      const anchored = new RegExp(`^(?:${pattern})$`);
      for (let j = 0; j < INPUTS_PER_CASE; j++) {
        const input = genInput(rng);
        const ours = search(minDfa, input);
        const theirs = oracle.exec(input);
        expect(ours?.start ?? null).toBe(theirs?.index ?? null);
        if (ours && theirs) {
          // Leftmost-longest can never be shorter than leftmost-first.
          expect(ours.end - ours.start).toBeGreaterThanOrEqual(theirs[0].length);
          expect(anchored.test(ours.text)).toBe(true);
        }
      }
    }
  });

  it('finds exactly the leftmost-longest matches, anchors included', () => {
    const rng = mulberry32(31337);
    for (let i = 0; i < CASES / 2; i++) {
      const pattern = genPattern(rng, 3);
      const { minDfa } = compile(pattern);
      for (let j = 0; j < INPUTS_PER_CASE; j++) {
        const input = genInput(rng);
        // True if the pattern matches exactly input[from, to), with anchors bound to the whole input.
        const spans = (from: number, to: number) => {
          const re = new RegExp(`(?<=^[\\s\\S]{${from}})(?:${pattern})(?<=^[\\s\\S]{${to}})`, 'y');
          re.lastIndex = from;
          return re.test(input);
        };
        const expected: [number, number][] = [];
        for (let from = 0; from <= input.length; ) {
          let to = input.length;
          while (to >= from && !spans(from, to)) to--;
          if (to < from) {
            from++;
            continue;
          }
          expected.push([from, to]);
          from = to > from ? to : from + 1;
        }
        const found = findAll(minDfa, input).map((m) => [m.start, m.end]);
        expect(found, `/${pattern}/ on ${JSON.stringify(input)}`).toEqual(expected);
      }
    }
  });

  it('keeps NFA simulation, DFA and minimal DFA equivalent', () => {
    const rng = mulberry32(2026);
    for (let i = 0; i < CASES / 2; i++) {
      const pattern = genPattern(rng, 4);
      const c = compile(pattern);
      for (let j = 0; j < INPUTS_PER_CASE; j++) {
        const input = genInput(rng);
        const expected = simulateNfa(c.nfa, input).accepted;
        expect(fullMatch(c.dfa, input), pattern).toBe(expected);
        expect(fullMatch(c.minDfa, input), pattern).toBe(expected);
      }
    }
  });

  it('never grows when minimizing and reaches a fixed point', () => {
    const rng = mulberry32(99);
    for (let i = 0; i < CASES / 2; i++) {
      const c = compile(genPattern(rng, 4));
      expect(c.minDfa.states.length).toBeLessThanOrEqual(c.dfa.states.length);
      expect(minimizeDfa(c.minDfa).states.length).toBe(c.minDfa.states.length);
    }
  });
});

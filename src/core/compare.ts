import { partitionAlphabet } from './alphabet';
import type { CharSet } from './charset';
import { DEAD, type Dfa } from './dfa';
import { RegexLimitError } from './errors';

export const MAX_PRODUCT_STATES = 200_000;

export type Relation = 'equivalent' | 'subset' | 'superset' | 'disjoint' | 'overlap';

export interface Comparison {
  /** How the language of `a` relates to the language of `b` (`subset`: a is strictly inside b). */
  relation: Relation;
  /** A shortest string in L(a) and not in L(b), or null if there is none. */
  onlyA: string | null;
  /** A shortest string in L(b) and not in L(a). */
  onlyB: string | null;
  /** A shortest string in both. */
  both: string | null;
}

/** Code ranges tried, in order, when picking the character that stands for a class. */
const READABLE: readonly (readonly [number, number])[] = [
  [0x61, 0x7a],
  [0x30, 0x39],
  [0x41, 0x5a],
  [0x21, 0x7e],
  [0x20, 0x20],
];

function representative(set: CharSet): { code: number; rank: number } {
  for (const [rank, [from, to]] of READABLE.entries()) {
    for (const [lo, hi] of set.ranges) {
      if (hi >= from && lo <= to) return { code: Math.max(lo, from), rank };
    }
  }
  return { code: set.min, rank: READABLE.length };
}

/**
 * Compares the full-match languages of two DFAs by a breadth-first walk of their
 * product, so every witness found is a shortest one.
 */
export function compareDfas(a: Dfa, b: Dfa, maxStates = MAX_PRODUCT_STATES): Comparison {
  // Classes of the joint alphabet: neither automaton tells two members apart.
  const symbols = partitionAlphabet([...a.alphabet.classes, ...b.alphabet.classes])
    .classes.map(representative)
    .sort((x, y) => x.rank - y.rank || x.code - y.code)
    .map(({ code }) => ({ code, inA: a.alphabet.classify(code), inB: b.alphabet.classify(code) }));

  const next = (dfa: Dfa, state: number, cls: number) =>
    state === DEAD || cls === -1 ? DEAD : dfa.transitions[state][cls];
  const accepts = (dfa: Dfa, state: number) => state !== DEAD && dfa.states[state].acceptingAtEnd;

  const pairs: [number, number][] = [[a.start, b.start]];
  const parent = [-1];
  const via = [0];
  const width = b.states.length + 1;
  const seen = new Set([(a.start + 1) * width + b.start + 1]);

  const spell = (index: number): string => {
    const codes: number[] = [];
    for (let i = index; parent[i] !== -1; i = parent[i]) codes.push(via[i]);
    return codes.reverse().map((c) => String.fromCharCode(c)).join('');
  };

  let onlyA: string | null = null;
  let onlyB: string | null = null;
  let both: string | null = null;

  for (let i = 0; i < pairs.length; i++) {
    const [s, t] = pairs[i];
    const [hitA, hitB] = [accepts(a, s), accepts(b, t)];
    if (hitA && hitB) both ??= spell(i);
    else if (hitA) onlyA ??= spell(i);
    else if (hitB) onlyB ??= spell(i);
    if (onlyA !== null && onlyB !== null && both !== null) break;

    for (const { code, inA, inB } of symbols) {
      const u = next(a, s, inA);
      const v = next(b, t, inB);
      if (u === DEAD && v === DEAD) continue;
      const key = (u + 1) * width + v + 1;
      if (seen.has(key)) continue;
      if (seen.size >= maxStates) {
        throw new RegexLimitError(`Comparison exceeds ${maxStates} product states`, maxStates);
      }
      seen.add(key);
      pairs.push([u, v]);
      parent.push(i);
      via.push(code);
    }
  }

  const relation: Relation =
    onlyA === null
      ? onlyB === null
        ? 'equivalent'
        : 'subset'
      : onlyB === null
        ? 'superset'
        : both === null
          ? 'disjoint'
          : 'overlap';
  return { relation, onlyA, onlyB, both };
}

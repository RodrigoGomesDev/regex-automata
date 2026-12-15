import { CharSet } from './charset';

/**
 * A partition of the code-unit space into equivalence classes: two characters
 * share a class iff every character set in the pattern treats them the same.
 * The DFA transitions over class ids instead of 65,536 individual characters,
 * so `[a-z]` costs one transition rather than 26.
 */
export interface Alphabet {
  /** Disjoint symbol classes; transitions are indexed by position in this array. */
  readonly classes: readonly CharSet[];
  /** Class id for a code unit, or -1 if no transition in the automaton can consume it. */
  classify(code: number): number;
  /** Ids of the classes whose union is exactly `set` (assuming `set` was part of the partition). */
  classesOf(set: CharSet): number[];
}

export function partitionAlphabet(sets: readonly CharSet[]): Alphabet {
  const unique = dedupe(sets.filter((s) => !s.isEmpty));

  // Every range boundary splits the code-unit line; between two consecutive
  // boundaries all characters belong to exactly the same input sets.
  const cuts = new Set<number>();
  for (const s of unique) {
    for (const [lo, hi] of s.ranges) {
      cuts.add(lo);
      cuts.add(hi + 1);
    }
  }
  const points = [...cuts].sort((a, b) => a - b);

  const intervalStarts: number[] = [];
  const intervalClass: number[] = [];
  const classRanges: [number, number][][] = [];
  const classBySignature = new Map<string, number>();

  for (let i = 0; i + 1 < points.length; i++) {
    const lo = points[i];
    const hi = points[i + 1] - 1;
    const signature = unique
      .map((s, idx) => (s.has(lo) ? idx : -1))
      .filter((idx) => idx >= 0)
      .join(',');
    let cls = -1;
    if (signature !== '') {
      cls = classBySignature.get(signature) ?? -1;
      if (cls === -1) {
        cls = classRanges.length;
        classBySignature.set(signature, cls);
        classRanges.push([]);
      }
      classRanges[cls].push([lo, hi]);
    }
    intervalStarts.push(lo);
    intervalClass.push(cls);
  }
  if (points.length > 0) {
    // Everything after the last boundary is outside every set.
    intervalStarts.push(points[points.length - 1]);
    intervalClass.push(-1);
  }

  const classes = classRanges.map((r) => CharSet.fromRanges(r));

  const classify = (code: number): number => {
    let lo = 0;
    let hi = intervalStarts.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (intervalStarts[mid] <= code) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found === -1 ? -1 : intervalClass[found];
  };

  const classesOf = (set: CharSet): number[] => {
    const ids: number[] = [];
    classes.forEach((cls, id) => {
      if (set.has(cls.min)) ids.push(id);
    });
    return ids;
  };

  return { classes, classify, classesOf };
}

function dedupe(sets: CharSet[]): CharSet[] {
  const byKey = new Map<string, CharSet>();
  for (const s of sets) byKey.set(s.key(), s);
  return [...byKey.values()];
}

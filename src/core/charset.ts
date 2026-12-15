/**
 * Immutable set of UTF-16 code units, stored as sorted, disjoint, non-adjacent
 * inclusive ranges. The engine works on code units (like a JavaScript RegExp
 * without the `u` flag), so the universe is 0x0000..0xFFFF.
 */
export const MAX_CODE_UNIT = 0xffff;

export type Range = readonly [lo: number, hi: number];

export class CharSet {
  readonly ranges: readonly Range[];

  private constructor(ranges: readonly Range[]) {
    this.ranges = ranges;
  }

  static readonly EMPTY = new CharSet([]);
  static readonly ALL = new CharSet([[0, MAX_CODE_UNIT]]);

  static of(char: string | number): CharSet {
    const code = typeof char === 'number' ? char : char.charCodeAt(0);
    return new CharSet([[code, code]]);
  }

  static range(lo: number | string, hi: number | string): CharSet {
    const a = typeof lo === 'number' ? lo : lo.charCodeAt(0);
    const b = typeof hi === 'number' ? hi : hi.charCodeAt(0);
    if (a > b) throw new RangeError(`Invalid range: ${a} > ${b}`);
    return new CharSet([[a, b]]);
  }

  /** Builds a normalized set from arbitrary (possibly overlapping) ranges. */
  static fromRanges(ranges: Iterable<Range>): CharSet {
    const sorted = [...ranges]
      .map(([lo, hi]) => [Math.max(0, lo), Math.min(MAX_CODE_UNIT, hi)] as const)
      .filter(([lo, hi]) => lo <= hi)
      .sort((x, y) => x[0] - y[0]);
    const merged: [number, number][] = [];
    for (const [lo, hi] of sorted) {
      const last = merged[merged.length - 1];
      if (last && lo <= last[1] + 1) {
        last[1] = Math.max(last[1], hi);
      } else {
        merged.push([lo, hi]);
      }
    }
    return new CharSet(merged);
  }

  static union(...sets: CharSet[]): CharSet {
    return CharSet.fromRanges(sets.flatMap((s) => s.ranges));
  }

  get isEmpty(): boolean {
    return this.ranges.length === 0;
  }

  get isAll(): boolean {
    return this.ranges.length === 1 && this.ranges[0][0] === 0 && this.ranges[0][1] === MAX_CODE_UNIT;
  }

  /** Number of code units in the set. */
  get size(): number {
    return this.ranges.reduce((n, [lo, hi]) => n + hi - lo + 1, 0);
  }

  /** Smallest member, or -1 when empty. */
  get min(): number {
    return this.ranges.length === 0 ? -1 : this.ranges[0][0];
  }

  has(code: number): boolean {
    let lo = 0;
    let hi = this.ranges.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const [a, b] = this.ranges[mid];
      if (code < a) hi = mid - 1;
      else if (code > b) lo = mid + 1;
      else return true;
    }
    return false;
  }

  union(other: CharSet): CharSet {
    return CharSet.union(this, other);
  }

  complement(): CharSet {
    const out: [number, number][] = [];
    let next = 0;
    for (const [lo, hi] of this.ranges) {
      if (lo > next) out.push([next, lo - 1]);
      next = hi + 1;
    }
    if (next <= MAX_CODE_UNIT) out.push([next, MAX_CODE_UNIT]);
    return new CharSet(out);
  }

  intersect(other: CharSet): CharSet {
    const out: [number, number][] = [];
    let i = 0;
    let j = 0;
    while (i < this.ranges.length && j < other.ranges.length) {
      const [a1, b1] = this.ranges[i];
      const [a2, b2] = other.ranges[j];
      const lo = Math.max(a1, a2);
      const hi = Math.min(b1, b2);
      if (lo <= hi) out.push([lo, hi]);
      if (b1 < b2) i++;
      else j++;
    }
    return new CharSet(out);
  }

  subtract(other: CharSet): CharSet {
    return this.intersect(other.complement());
  }

  equals(other: CharSet): boolean {
    if (this.ranges.length !== other.ranges.length) return false;
    return this.ranges.every(([lo, hi], i) => lo === other.ranges[i][0] && hi === other.ranges[i][1]);
  }

  /** Stable string key, useful for maps and memoization. */
  key(): string {
    return this.ranges.map(([lo, hi]) => (lo === hi ? `${lo}` : `${lo}-${hi}`)).join(',');
  }
}

const LINE_TERMINATORS = CharSet.fromRanges([
  [0x0a, 0x0a],
  [0x0d, 0x0d],
  [0x2028, 0x2029],
]);

/** Predefined classes, matching JavaScript RegExp semantics without flags. */
export const CLASSES = {
  digit: CharSet.range('0', '9'),
  word: CharSet.fromRanges([
    [0x30, 0x39],
    [0x41, 0x5a],
    [0x5f, 0x5f],
    [0x61, 0x7a],
  ]),
  space: CharSet.fromRanges([
    [0x09, 0x0d],
    [0x20, 0x20],
    [0xa0, 0xa0],
    [0x1680, 0x1680],
    [0x2000, 0x200a],
    [0x2028, 0x2029],
    [0x202f, 0x202f],
    [0x205f, 0x205f],
    [0x3000, 0x3000],
    [0xfeff, 0xfeff],
  ]),
  dot: LINE_TERMINATORS.complement(),
} as const;

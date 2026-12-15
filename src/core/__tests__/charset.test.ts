import { describe, expect, it } from 'vitest';
import { CharSet, CLASSES, MAX_CODE_UNIT } from '../charset';

describe('CharSet', () => {
  it('normalizes overlapping and adjacent ranges', () => {
    const set = CharSet.fromRanges([
      [10, 20],
      [15, 30],
      [31, 31],
      [40, 50],
    ]);
    expect(set.ranges).toEqual([
      [10, 31],
      [40, 50],
    ]);
  });

  it('clamps ranges to the code-unit universe and drops empty ones', () => {
    const set = CharSet.fromRanges([
      [-5, 2],
      [0xfff0, 0x20000],
      [9, 3],
    ]);
    expect(set.ranges).toEqual([
      [0, 2],
      [0xfff0, MAX_CODE_UNIT],
    ]);
  });

  it('answers membership with binary search', () => {
    const set = CharSet.fromRanges([
      [1, 3],
      [10, 12],
      [100, 100],
    ]);
    expect([0, 1, 3, 4, 11, 99, 100, 101].map((c) => set.has(c))).toEqual([
      false,
      true,
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it('computes complement, including both edges of the universe', () => {
    expect(CharSet.EMPTY.complement().isAll).toBe(true);
    expect(CharSet.ALL.complement().isEmpty).toBe(true);
    expect(CharSet.range(0, 9).complement().ranges).toEqual([[10, MAX_CODE_UNIT]]);
    expect(CharSet.of('b').complement().ranges).toEqual([
      [0, 97],
      [99, MAX_CODE_UNIT],
    ]);
  });

  it('computes intersection and difference', () => {
    const az = CharSet.range('a', 'z');
    const vowels = CharSet.union(...'aeiou'.split('').map((c) => CharSet.of(c)));
    expect(az.intersect(CharSet.range('x', '~')).equals(CharSet.range('x', 'z'))).toBe(true);
    expect(az.subtract(vowels).size).toBe(21);
    expect(az.intersect(CharSet.range('0', '9')).isEmpty).toBe(true);
  });

  it('reports size, min and a stable key', () => {
    const set = CharSet.fromRanges([
      [5, 5],
      [7, 9],
    ]);
    expect(set.size).toBe(4);
    expect(set.min).toBe(5);
    expect(CharSet.EMPTY.min).toBe(-1);
    expect(set.key()).toBe('5,7-9');
  });

  it('rejects inverted explicit ranges', () => {
    expect(() => CharSet.range('z', 'a')).toThrow(RangeError);
  });

  it('defines predefined classes like JavaScript', () => {
    for (let c = 0; c <= MAX_CODE_UNIT; c += 7) {
      const ch = String.fromCharCode(c);
      expect(CLASSES.digit.has(c)).toBe(/\d/.test(ch));
      expect(CLASSES.word.has(c)).toBe(/\w/.test(ch));
      expect(CLASSES.space.has(c)).toBe(/\s/.test(ch));
      expect(CLASSES.dot.has(c)).toBe(/./.test(ch));
    }
  });
});

import { describe, expect, it } from 'vitest';
import { compile } from '../compile';
import { RegexError, RegexSyntaxError } from '../errors';
import { dfaGraphEdges, nfaGraphEdges } from '../format';
import { findAll } from '../match';

const distinct = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(0x4e00 + i)).join('');

describe('hostile patterns and inputs', () => {
  it('rejects deep nesting with a syntax error instead of overflowing the stack', () => {
    expect(() => compile('('.repeat(20_000) + ')'.repeat(20_000))).toThrow(RegexSyntaxError);
  });

  it('accepts a character class with hundreds of thousands of members', () => {
    expect(compile(`[${'a'.repeat(300_000)}]`).stats.minDfaStates).toBe(2);
  });

  it('bounds the time spent on patterns with many distinct characters', () => {
    const started = performance.now();
    expect(() => compile(distinct(4000))).toThrow(RegexError);
    compile(distinct(600));
    expect(performance.now() - started).toBeLessThan(2500);
  });

  it('bounds the time spent on subset construction over large NFAs', () => {
    const started = performance.now();
    expect(() => compile('(a|b){0,1000}(a|b){0,1000}(a|b){0,1000}')).toThrow(RegexError);
    expect(performance.now() - started).toBeLessThan(2500);
  });

  it('finds all matches in linear time when a prefix keeps failing', () => {
    const { minDfa } = compile('a*b');
    const input = 'a'.repeat(40_000);
    const started = performance.now();
    expect(findAll(minDfa, input)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('edge labels', () => {
  it.each(['.', '^', '$'])('distinguishes a literal %s from the operator', (ch) => {
    const c = compile(`\\${ch}`);
    expect(dfaGraphEdges(c.minDfa).map((e) => e.label)).toEqual([`\\${ch}`]);
    expect(nfaGraphEdges(c.nfa).map((e) => e.label)).toContain(`\\${ch}`);
  });
});

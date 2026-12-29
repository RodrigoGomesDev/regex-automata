import { describe, expect, it } from 'vitest';
import { compareDfas, type Comparison } from '../compare';
import { compile } from '../compile';
import { RegexLimitError } from '../errors';

const run = (a: string, b: string): Comparison => compareDfas(compile(a).minDfa, compile(b).minDfa);

describe('language comparison', () => {
  it.each([
    ['(a|b)*', '(a*b*)*', 'equivalent'],
    ['a+', 'aa*', 'equivalent'],
    ['[0-9]', '\\d', 'equivalent'],
    ['^ab$', 'ab', 'equivalent'],
    ['ab', 'a.', 'subset'],
    ['\\w+', '\\d+', 'superset'],
    ['a+', 'b+', 'disjoint'],
    ['a*b', 'ab*', 'overlap'],
    ['[]', 'a', 'subset'],
    ['[]', '[]', 'equivalent'],
  ])('/%s/ against /%s/ is %s', (a, b, relation) => {
    expect(run(a, b).relation).toBe(relation);
  });

  it('returns shortest witnesses, preferring readable characters', () => {
    expect(run('a*b', 'ab*')).toMatchObject({ onlyA: 'b', onlyB: 'a', both: 'ab' });
    expect(run('.*', '.+')).toMatchObject({ onlyA: '', onlyB: null, both: 'a' });
    expect(run('[^x]', 'x').onlyA).toBe('a');
  });

  it('refuses a product that is too large to explore', () => {
    const dfa = compile('a{20}').minDfa;
    expect(() => compareDfas(dfa, dfa, 10)).toThrow(RegexLimitError);
  });

  it('agrees with RegExp over every short string', () => {
    let seed = 20261229;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const atoms = ['a', 'b', 'c', '[ab]', '[^a]', '.'];
    const gen = (depth: number): string => {
      if (depth === 0 || rnd(3) === 0) return atoms[rnd(atoms.length)];
      if (rnd(3) === 0) return `(?:${gen(depth - 1)})${['*', '+', '?'][rnd(3)]}`;
      return rnd(2) === 0 ? gen(depth - 1) + gen(depth - 1) : `(?:${gen(depth - 1)}|${gen(depth - 1)})`;
    };
    const words = [''];
    for (let i = 0; words[i].length < 5; i++) words.push(...['a', 'b', 'c', '\n'].map((ch) => words[i] + ch));
    words.sort((x, y) => x.length - y.length);

    for (let i = 0; i < 600; i++) {
      const [p, q] = [gen(3), gen(3)];
      const [a, b] = [new RegExp(`^(?:${p})$`), new RegExp(`^(?:${q})$`)];
      const result = run(p, q);
      const check = (witness: string | null, expected: (w: string) => boolean) => {
        const found = words.find(expected);
        if (witness !== null) expect(expected(witness), `/${p}/ /${q}/ ${JSON.stringify(witness)}`).toBe(true);
        if (found !== undefined) expect(witness?.length, `/${p}/ /${q}/`).toBe(found.length);
      };
      check(result.onlyA, (w) => a.test(w) && !b.test(w));
      check(result.onlyB, (w) => !a.test(w) && b.test(w));
      check(result.both, (w) => a.test(w) && b.test(w));
    }
  });
});

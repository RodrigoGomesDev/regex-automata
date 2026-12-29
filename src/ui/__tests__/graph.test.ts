import { describe, expect, it } from 'vitest';
import { compile } from '../../core';
import { dfaModel, isDrawable, shortLabel } from '../graph/layout';
import { follow, pinch } from '../graph/view';
import { animatedInput, MAX_ANIMATED } from '../animation';

describe('drawing limit', () => {
  it('shortens labels that would swamp the graph', () => {
    expect(shortLabel('a'.repeat(300))).toHaveLength(28);
    expect(shortLabel('[a-z]')).toBe('[a-z]');
  });

  it('draws small automata and long chains', () => {
    expect(isDrawable(dfaModel(compile('(a|b)*abb').minDfa, ''))).toBe(true);
    expect(isDrawable(dfaModel(compile('a{150}').minDfa, ''))).toBe(true);
  });

  it('refuses graphs whose layout would freeze the page', () => {
    expect(isDrawable(dfaModel(compile('(a|b)*a(a|b){8}').minDfa, ''))).toBe(false);
    expect(isDrawable(dfaModel(compile('a{1000}').minDfa, ''))).toBe(false);
  });
});

describe('view', () => {
  it('pans vertically to an active state below the viewport', () => {
    const view = follow({ k: 1, x: 0, y: 0 }, [{ x: 100, y: 900 }], 360, 340);
    expect(view.y + 900).toBeGreaterThan(0);
    expect(view.y + 900).toBeLessThan(340);
    expect(view.x).toBe(0);
  });

  it('zooms around the midpoint of a two-finger gesture', () => {
    const before = [{ x: 80, y: 100 }, { x: 120, y: 100 }] as const;
    const after = [{ x: 60, y: 100 }, { x: 140, y: 100 }] as const;
    expect(pinch({ k: 1, x: 0, y: 0 }, before, after)).toEqual({ k: 2, x: -100, y: -100 });
  });
});

describe('long inputs', () => {
  it('animates a bounded prefix', () => {
    expect(animatedInput('abc')).toBe('abc');
    expect(animatedInput('a'.repeat(40_000))).toHaveLength(MAX_ANIMATED);
  });
});

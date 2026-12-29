// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { useHashState } from '../hooks/useHashState';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('follows edits to the URL hash after the first render', async () => {
  let seen = '';
  function Probe() {
    const [state] = useHashState({ pattern: 'a', input: '', other: '' });
    seen = state.pattern;
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Probe)));
  expect(seen).toBe('a');
  await act(async () => {
    window.location.hash = 'p=xyz&s=q';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  expect(seen).toBe('xyz');
  await act(async () => root.unmount());
});

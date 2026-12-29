import { useEffect, useState } from 'react';

interface Shared {
  pattern: string;
  input: string;
  /** Second pattern for the language comparison; empty when unused. */
  other: string;
}

function read(fallback: Shared): Shared {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const pattern = params.get('p');
  return pattern === null ? fallback : { pattern, input: params.get('s') ?? '', other: params.get('q') ?? '' };
}

/** Keeps the patterns and the test string in the URL hash so a link reproduces the view. */
export function useHashState(fallback: Shared) {
  const [state, setState] = useState<Shared>(() => read(fallback));

  useEffect(() => {
    const params = new URLSearchParams({ p: state.pattern, s: state.input });
    if (state.other !== '') params.set('q', state.other);
    window.history.replaceState(null, '', `#${params.toString()}`);
  }, [state]);

  useEffect(() => {
    // Fired by address-bar edits and links, not by replaceState.
    const onHashChange = () => setState(read);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return [state, setState] as const;
}

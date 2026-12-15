import { useEffect, useState } from 'react';

interface Shared {
  pattern: string;
  input: string;
}

function read(fallback: Shared): Shared {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const pattern = params.get('p');
  const input = params.get('s');
  return pattern === null ? fallback : { pattern, input: input ?? '' };
}

/** Keeps pattern and test string in the URL hash so a link reproduces the view. */
export function useHashState(fallback: Shared) {
  const [state, setState] = useState<Shared>(() => read(fallback));

  useEffect(() => {
    const params = new URLSearchParams({ p: state.pattern, s: state.input });
    window.history.replaceState(null, '', `#${params.toString()}`);
  }, [state]);

  return [state, setState] as const;
}

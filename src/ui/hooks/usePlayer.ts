import { useCallback, useEffect, useState } from 'react';

export interface Player {
  step: number;
  last: number;
  playing: boolean;
  speed: number;
  toggle(): void;
  next(): void;
  prev(): void;
  reset(): void;
  seek(step: number): void;
  setSpeed(speed: number): void;
}

interface PlayerState {
  resetKey: string;
  step: number;
  playing: boolean;
}

/**
 * Drives the step-by-step animation over `stepCount` steps. Changing
 * `resetKey` (pattern or input) rewinds to the first step.
 */
export function usePlayer(stepCount: number, resetKey: string): Player {
  const last = Math.max(0, stepCount - 1);
  const [state, setState] = useState<PlayerState>({ resetKey, step: 0, playing: false });
  const [speed, setSpeed] = useState(2);

  // Adjusting state during render is the recommended way to reset on prop change.
  if (state.resetKey !== resetKey) {
    setState({ resetKey, step: 0, playing: false });
  }
  const step = Math.min(state.step, last);

  useEffect(() => {
    if (!state.playing) return;
    const timer = window.setTimeout(() => {
      setState((s) => {
        const nextStep = Math.min(s.step + 1, last);
        return { ...s, step: nextStep, playing: nextStep < last };
      });
    }, 1000 / speed);
    return () => window.clearTimeout(timer);
  }, [state.playing, state.step, speed, last]);

  const toggle = useCallback(() => {
    setState((s) => {
      if (s.playing) return { ...s, playing: false };
      // Pressing play at the end restarts from the beginning.
      return { ...s, step: s.step >= last ? 0 : s.step, playing: last > 0 };
    });
  }, [last]);
  const next = useCallback(() => setState((s) => ({ ...s, playing: false, step: Math.min(s.step + 1, last) })), [last]);
  const prev = useCallback(() => setState((s) => ({ ...s, playing: false, step: Math.max(s.step - 1, 0) })), []);
  const reset = useCallback(() => setState((s) => ({ ...s, playing: false, step: 0 })), []);
  const seek = useCallback(
    (target: number) => setState((s) => ({ ...s, playing: false, step: Math.max(0, Math.min(target, last)) })),
    [last],
  );

  return { step, last, playing: state.playing, speed, toggle, next, prev, reset, seek, setSpeed };
}

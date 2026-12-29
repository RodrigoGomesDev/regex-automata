import { DEAD, type Dfa } from './dfa';
import { createCloser, type Nfa } from './nfa';

export interface Match {
  /** Inclusive start index (UTF-16 code units). */
  start: number;
  /** Exclusive end index. */
  end: number;
  text: string;
}

function step(dfa: Dfa, state: number, code: number): number {
  if (state === DEAD) return DEAD;
  const cls = dfa.alphabet.classify(code);
  return cls === -1 ? DEAD : dfa.transitions[state][cls];
}

/** True if the whole input belongs to the language of the DFA. */
export function fullMatch(dfa: Dfa, input: string): boolean {
  let state = dfa.start;
  for (let i = 0; i < input.length && state !== DEAD; i++) {
    state = step(dfa, state, input.charCodeAt(i));
  }
  return state !== DEAD && dfa.states[state].acceptingAtEnd;
}

/**
 * Finds all non-overlapping matches, scanning left to right. Each match is the
 * leftmost-longest one (POSIX semantics), which is what a DFA naturally gives.
 * Like JavaScript's `matchAll`, an empty match advances the scan by one.
 */
export function findAll(dfa: Dfa, input: string): Match[] {
  const matchAt = createMatcher(dfa, input);
  const matches: Match[] = [];
  let pos = 0;
  while (pos <= input.length) {
    const end = matchAt(pos);
    if (end === -1) {
      pos++;
      continue;
    }
    matches.push({ start: pos, end, text: input.slice(pos, end) });
    pos = end > pos ? end : pos + 1;
  }
  return matches;
}

/** First match, or null. */
export function search(dfa: Dfa, input: string): Match | null {
  const matchAt = createMatcher(dfa, input);
  for (let pos = 0; pos <= input.length; pos++) {
    const end = matchAt(pos);
    if (end !== -1) return { start: pos, end, text: input.slice(pos, end) };
  }
  return null;
}

/** End index of the longest match starting at `pos`, or -1. */
export function longestMatchAt(dfa: Dfa, input: string, pos: number): number {
  return createMatcher(dfa, input)(pos);
}

const MAX_MEMO = 1_000_000;

/**
 * Longest-match scanner over one input. It remembers the (state, position)
 * pairs that never reach another accept (Reps' maximal-munch memoization), so
 * scanning every start position stays linear instead of quadratic.
 */
function createMatcher(dfa: Dfa, input: string): (pos: number) => number {
  const failed = new Set<number>();
  const width = dfa.states.length;
  return (pos) => {
    let state = pos === 0 ? dfa.start : dfa.searchStart;
    let last = -1;
    let pending: number[] = [];
    for (let i = pos; state !== DEAD; i++) {
      const key = i * width + state;
      if (failed.has(key)) break;
      const s = dfa.states[state];
      if (i === input.length ? s.acceptingAtEnd : s.accepting) {
        last = i;
        pending = [];
      } else {
        pending.push(key);
      }
      if (i === input.length) break;
      state = step(dfa, state, input.charCodeAt(i));
    }
    for (const key of pending) if (failed.size < MAX_MEMO) failed.add(key);
    return last;
  };
}

export interface DfaTrace {
  /** `states[i]` is the state after consuming `i` characters (DEAD once stuck). */
  states: number[];
  accepted: boolean;
}

/** Runs the DFA over the full input, recording the state at every position. */
export function traceDfa(dfa: Dfa, input: string): DfaTrace {
  const states = [dfa.start];
  let state = dfa.start;
  for (let i = 0; i < input.length; i++) {
    state = step(dfa, state, input.charCodeAt(i));
    states.push(state);
  }
  return { states, accepted: state !== DEAD && dfa.states[state].acceptingAtEnd };
}

export interface NfaStep {
  /** Number of characters consumed so far. */
  position: number;
  /** Character consumed to reach this step (null for the initial step). */
  char: string | null;
  /** Active NFA states after the epsilon closure, sorted. */
  active: number[];
}

export interface NfaTrace {
  steps: NfaStep[];
  accepted: boolean;
}

/**
 * Simulates the NFA directly (Thompson's algorithm), exposing the set of active
 * states at every position. This is what the step-by-step animation replays.
 */
export function simulateNfa(nfa: Nfa, input: string): NfaTrace {
  const ctx = (i: number) => ({ atStart: i === 0, atEnd: i === input.length });
  const close = createCloser(nfa);
  let active = close([nfa.start], ctx(0));
  const steps: NfaStep[] = [{ position: 0, char: null, active }];

  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    const next = new Set<number>();
    for (const s of active) {
      for (const e of nfa.out[s]) {
        if (e.label.kind === 'set' && e.label.set.has(code)) next.add(e.to);
      }
    }
    active = close(next, ctx(i + 1));
    steps.push({ position: i + 1, char: input[i], active });
  }

  return { steps, accepted: active.includes(nfa.accept) };
}

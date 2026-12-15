import { partitionAlphabet, type Alphabet } from './alphabet';
import type { CharSet } from './charset';
import { RegexLimitError } from './errors';
import { epsilonClosure, hasStartAssertion, type Nfa } from './nfa';

export const MAX_DFA_STATES = 5_000;

/** Sentinel for "no transition": the implicit dead state. */
export const DEAD = -1;

export interface DfaState {
  id: number;
  /**
   * For a DFA built by subset construction: the NFA states it stands for.
   * For a minimized DFA: the ids of the merged states in the source DFA.
   */
  members: number[];
  /** Accepts here, regardless of what follows (a match may end at this position). */
  accepting: boolean;
  /** Accepts if the input ends here; differs from `accepting` only when `$` is involved. */
  acceptingAtEnd: boolean;
}

/**
 * Deterministic automaton over the symbol classes of `alphabet`. The transition
 * table is partial: missing transitions go to the implicit dead state.
 */
export interface Dfa {
  alphabet: Alphabet;
  states: DfaState[];
  /** `transitions[state][classId]` → next state or DEAD. */
  transitions: number[][];
  /** Start state at position 0, where `^` holds. */
  start: number;
  /** Start state used when a search begins at position > 0 (may be DEAD). */
  searchStart: number;
}

/** Converts an NFA into an equivalent DFA with the subset (powerset) construction. */
export function buildDfa(nfa: Nfa, maxStates = MAX_DFA_STATES): Dfa {
  const setEdges = nfa.edges.filter((e) => e.label.kind === 'set');
  const alphabet = partitionAlphabet(setEdges.map((e) => (e.label as { set: CharSet }).set));
  const edgeClasses = new Map(setEdges.map((e) => [e, alphabet.classesOf((e.label as { set: CharSet }).set)]));
  const distinguishStart = hasStartAssertion(nfa);

  const states: DfaState[] = [];
  const transitions: number[][] = [];
  const index = new Map<string, number>();
  const queue: number[] = [];

  const intern = (members: number[], isStart: boolean): number => {
    if (members.length === 0) return DEAD;
    const key = (isStart && distinguishStart ? '^' : '') + members.join(',');
    const existing = index.get(key);
    if (existing !== undefined) return existing;
    if (states.length >= maxStates) {
      throw new RegexLimitError(`DFA exceeds ${maxStates} states (subset construction blew up)`, maxStates);
    }
    const id = states.length;
    const atEnd = epsilonClosure(nfa, members, { atStart: isStart, atEnd: true });
    states.push({
      id,
      members,
      accepting: members.includes(nfa.accept),
      acceptingAtEnd: atEnd.includes(nfa.accept),
    });
    transitions.push(new Array<number>(alphabet.classes.length).fill(DEAD));
    index.set(key, id);
    queue.push(id);
    return id;
  };

  const start = intern(epsilonClosure(nfa, [nfa.start], { atStart: true, atEnd: false }), true);
  const searchStart = intern(epsilonClosure(nfa, [nfa.start], { atStart: false, atEnd: false }), false);

  for (let qi = 0; qi < queue.length; qi++) {
    const id = queue[qi];
    const targetsByClass = new Map<number, Set<number>>();
    for (const s of states[id].members) {
      for (const e of nfa.out[s]) {
        if (e.label.kind !== 'set') continue;
        for (const cls of edgeClasses.get(e)!) {
          let bucket = targetsByClass.get(cls);
          if (!bucket) targetsByClass.set(cls, (bucket = new Set()));
          bucket.add(e.to);
        }
      }
    }
    for (const [cls, targets] of targetsByClass) {
      const closure = epsilonClosure(nfa, targets, { atStart: false, atEnd: false });
      transitions[id][cls] = intern(closure, false);
    }
  }

  return { alphabet, states, transitions, start, searchStart };
}

/**
 * Minimizes a DFA with Moore's partition-refinement algorithm, then drops the
 * dead class and states unreachable from either start state. States of the
 * result are numbered in BFS order from the start state.
 */
export function minimizeDfa(dfa: Dfa): Dfa {
  const n = dfa.states.length;
  const k = dfa.alphabet.classes.length;
  const dead = n; // explicit dead state so "can never accept" states merge into it
  const step = (s: number, c: number): number => {
    if (s === dead) return dead;
    const t = dfa.transitions[s][c];
    return t === DEAD ? dead : t;
  };

  const flags = (s: number) =>
    s === dead ? '00' : `${+dfa.states[s].accepting}${+dfa.states[s].acceptingAtEnd}`;
  let block = renumber(Array.from({ length: n + 1 }, (_, s) => flags(s)));
  let blockCount = new Set(block).size;

  for (;;) {
    const signatures = block.map((b, s) => {
      let sig = `${b}`;
      for (let c = 0; c < k; c++) sig += `,${block[step(s, c)]}`;
      return sig;
    });
    const refined = renumber(signatures);
    const refinedCount = new Set(refined).size;
    block = refined;
    if (refinedCount === blockCount) break;
    blockCount = refinedCount;
  }

  const deadBlock = block[dead];
  const blockOf = (s: number) => (s === DEAD ? deadBlock : block[s]);

  // Renumber surviving blocks in BFS order from the start states.
  const order = new Map<number, number>();
  const representative: number[] = [];
  const queue: number[] = [];
  const visit = (s: number): number => {
    const b = blockOf(s);
    if (b === deadBlock) return DEAD;
    let id = order.get(b);
    if (id === undefined) {
      id = representative.length;
      order.set(b, id);
      representative.push(s);
      queue.push(s);
    }
    return id;
  };

  const start = visit(dfa.start);
  const searchStart = visit(dfa.searchStart);
  const transitions: number[][] = [];
  for (let qi = 0; qi < queue.length; qi++) {
    const s = queue[qi];
    const row = new Array<number>(k).fill(DEAD);
    for (let c = 0; c < k; c++) row[c] = visit(dfa.transitions[s][c]);
    transitions[qi] = row;
  }

  const membersByBlock = new Map<number, number[]>();
  for (let s = 0; s < n; s++) {
    const list = membersByBlock.get(block[s]);
    if (list) list.push(s);
    else membersByBlock.set(block[s], [s]);
  }
  const states: DfaState[] = representative.map((rep, id) => {
    return {
      id,
      members: membersByBlock.get(block[rep]) ?? [],
      accepting: dfa.states[rep].accepting,
      acceptingAtEnd: dfa.states[rep].acceptingAtEnd,
    };
  });

  if (start === DEAD) {
    // The language is empty; keep a single non-accepting start state so the
    // automaton is still drawable and has a well-defined start.
    return {
      alphabet: dfa.alphabet,
      states: [{ id: 0, members: [dfa.start], accepting: false, acceptingAtEnd: false }],
      transitions: [new Array<number>(k).fill(DEAD)],
      start: 0,
      searchStart: DEAD,
    };
  }

  return { alphabet: dfa.alphabet, states, transitions, start, searchStart };
}

function renumber(keys: string[]): number[] {
  const ids = new Map<string, number>();
  return keys.map((key) => {
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = ids.size));
    return id;
  });
}

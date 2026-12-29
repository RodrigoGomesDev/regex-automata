import { partitionAlphabet, type Alphabet } from './alphabet';
import type { CharSet } from './charset';
import { RegexLimitError } from './errors';
import { createCloser, hasStartAssertion, type Nfa } from './nfa';

export const MAX_DFA_STATES = 5_000;
/** Bounds the transition table (states x symbol classes). */
export const MAX_DFA_CELLS = 1_000_000;
/** Bounds the total size of the NFA state sets visited by subset construction. */
export const MAX_CLOSURE_WORK = 25_000_000;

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
  const hasEndAssertion = nfa.edges.some((e) => e.label.kind === 'assert' && e.label.anchor === 'end');
  const close = createCloser(nfa);
  let work = 0;
  const closure = (from: Iterable<number>, atStart: boolean, atEnd: boolean): number[] => {
    const result = close(from, { atStart, atEnd });
    work += result.length;
    if (work > MAX_CLOSURE_WORK) {
      throw new RegexLimitError('Subset construction is too expensive for this pattern', MAX_CLOSURE_WORK);
    }
    return result;
  };

  const states: DfaState[] = [];
  const transitions: number[][] = [];
  const index = new Map<string, number>();
  const queue: number[] = [];

  const intern = (members: number[], isStart: boolean): number => {
    if (members.length === 0) return DEAD;
    // State ids are below MAX_NFA_STATES, so each fits in one code unit of the key.
    let key = isStart && distinguishStart ? '^' : '';
    for (const m of members) key += String.fromCharCode(m + 0x100);
    const existing = index.get(key);
    if (existing !== undefined) return existing;
    if (states.length >= maxStates) {
      throw new RegexLimitError(`DFA exceeds ${maxStates} states (subset construction blew up)`, maxStates);
    }
    if ((states.length + 1) * alphabet.classes.length > MAX_DFA_CELLS) {
      throw new RegexLimitError(`DFA transition table exceeds ${MAX_DFA_CELLS} entries`, MAX_DFA_CELLS);
    }
    const id = states.length;
    const accepting = members.includes(nfa.accept);
    // Without `$` the end of input changes nothing, so the second closure is skipped.
    const acceptingAtEnd = hasEndAssertion ? closure(members, isStart, true).includes(nfa.accept) : accepting;
    states.push({
      id,
      members,
      accepting,
      acceptingAtEnd,
    });
    transitions.push(new Array<number>(alphabet.classes.length).fill(DEAD));
    index.set(key, id);
    queue.push(id);
    return id;
  };

  const start = intern(closure([nfa.start], true, false), true);
  const searchStart = intern(closure([nfa.start], false, false), false);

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
      transitions[id][cls] = intern(closure(targets, false, false), false);
    }
  }

  return { alphabet, states, transitions, start, searchStart };
}

/**
 * Minimizes a DFA with Hopcroft's partition-refinement algorithm, then drops the
 * dead class and states unreachable from either start state. States of the
 * result are numbered in BFS order from the start state.
 */
export function minimizeDfa(dfa: Dfa): Dfa {
  const n = dfa.states.length;
  const k = dfa.alphabet.classes.length;
  const dead = n; // explicit dead state so "can never accept" states merge into it
  const block = refine(dfa);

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

/** Block id of every state (the last entry is the dead state) in the coarsest stable partition. */
function refine(dfa: Dfa): Int32Array {
  const k = dfa.alphabet.classes.length;
  const size = dfa.states.length + 1;
  const dead = size - 1;
  const step = (s: number, c: number): number => {
    if (s === dead) return dead;
    const t = dfa.transitions[s][c];
    return t === DEAD ? dead : t;
  };

  // Predecessors of state t on class c: sources[first[c * size + t] .. first[c * size + t + 1]].
  const first = new Int32Array(k * size + 1);
  for (let c = 0; c < k; c++) for (let s = 0; s < size; s++) first[c * size + step(s, c) + 1]++;
  for (let i = 1; i < first.length; i++) first[i] += first[i - 1];
  const sources = new Int32Array(k * size);
  const cursor = first.slice();
  for (let c = 0; c < k; c++) for (let s = 0; s < size; s++) sources[cursor[c * size + step(s, c)]++] = s;

  // Blocks are contiguous slices of `elements`; marked members sit at the front of their slice.
  const elements = new Int32Array(size);
  const location = new Int32Array(size);
  const block = new Int32Array(size);
  const begin: number[] = [];
  const end: number[] = [];
  const marked: number[] = [];

  const byFlags = new Map<string, number[]>();
  for (let s = 0; s < size; s++) {
    const flags = s === dead ? '00' : `${+dfa.states[s].accepting}${+dfa.states[s].acceptingAtEnd}`;
    const list = byFlags.get(flags);
    if (list) list.push(s);
    else byFlags.set(flags, [s]);
  }
  let offset = 0;
  for (const members of byFlags.values()) {
    const id = begin.length;
    begin.push(offset);
    for (const s of members) {
      block[s] = id;
      location[s] = offset;
      elements[offset++] = s;
    }
    end.push(offset);
    marked.push(0);
  }

  const work = begin.map((_, id) => id);
  const queued = begin.map(() => true);
  while (work.length > 0) {
    const splitter = work.pop()!;
    queued[splitter] = false;
    const targets = elements.slice(begin[splitter], end[splitter]);
    for (let c = 0; c < k; c++) {
      const touched: number[] = [];
      for (const t of targets) {
        for (let i = first[c * size + t]; i < first[c * size + t + 1]; i++) {
          const s = sources[i];
          const b = block[s];
          const boundary = begin[b] + marked[b];
          if (location[s] < boundary) continue;
          if (marked[b]++ === 0) touched.push(b);
          const other = elements[boundary];
          elements[location[s]] = other;
          location[other] = location[s];
          elements[boundary] = s;
          location[s] = boundary;
        }
      }
      for (const b of touched) {
        const middle = begin[b] + marked[b];
        marked[b] = 0;
        if (middle === end[b]) continue;
        // The smaller half becomes the new block.
        const id = begin.length;
        if (middle - begin[b] <= end[b] - middle) {
          begin.push(begin[b]);
          end.push(middle);
          begin[b] = middle;
        } else {
          begin.push(middle);
          end.push(end[b]);
          end[b] = middle;
        }
        marked.push(0);
        for (let i = begin[id]; i < end[id]; i++) block[elements[i]] = id;
        queued.push(true);
        work.push(id);
      }
    }
  }
  return block;
}

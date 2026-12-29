import type { AstNode } from './ast';
import type { CharSet } from './charset';
import { RegexLimitError } from './errors';

export const MAX_NFA_STATES = 20_000;

export type NfaLabel =
  | { kind: 'epsilon' }
  | { kind: 'set'; set: CharSet }
  /** Zero-width assertion: `^` (start of input) or `$` (end of input). */
  | { kind: 'assert'; anchor: 'start' | 'end' };

export interface NfaEdge {
  from: number;
  to: number;
  label: NfaLabel;
}

/** Thompson NFA: exactly one start and one accepting state; states are 0..stateCount-1. */
export interface Nfa {
  stateCount: number;
  start: number;
  accept: number;
  edges: NfaEdge[];
  /** Outgoing edges indexed by state. */
  out: NfaEdge[][];
}

interface Fragment {
  start: number;
  end: number;
}

const EPSILON: NfaLabel = { kind: 'epsilon' };

/** Builds an NFA from an AST using Thompson's construction. */
export function buildNfa(ast: AstNode, maxStates = MAX_NFA_STATES): Nfa {
  const edges: NfaEdge[] = [];
  let stateCount = 0;

  const newState = (): number => {
    if (stateCount >= maxStates) {
      throw new RegexLimitError(`NFA exceeds ${maxStates} states; reduce repetition counts`, maxStates);
    }
    return stateCount++;
  };
  const connect = (from: number, to: number, label: NfaLabel = EPSILON) => {
    edges.push({ from, to, label });
  };

  const single = (label: NfaLabel): Fragment => {
    const start = newState();
    const end = newState();
    connect(start, end, label);
    return { start, end };
  };

  const concat = (frags: Fragment[]): Fragment => {
    for (let i = 1; i < frags.length; i++) connect(frags[i - 1].end, frags[i].start);
    return { start: frags[0].start, end: frags[frags.length - 1].end };
  };

  /** `node*` when `atLeastOnce` is false, `node+` otherwise. */
  const loop = (node: AstNode, atLeastOnce: boolean): Fragment => {
    const start = newState();
    const inner = build(node);
    const end = newState();
    connect(start, inner.start);
    connect(inner.end, inner.start);
    connect(inner.end, end);
    if (!atLeastOnce) connect(start, end);
    return { start, end };
  };

  const optional = (node: AstNode): Fragment => {
    const start = newState();
    const inner = build(node);
    const end = newState();
    connect(start, inner.start);
    connect(inner.end, end);
    connect(start, end);
    return { start, end };
  };

  const repeat = (child: AstNode, min: number, max: number | null): Fragment => {
    if (min === 0 && max === null) return loop(child, false);
    if (min === 1 && max === null) return loop(child, true);
    if (min === 0 && max === 1) return optional(child);
    if (max === 0) return single(EPSILON);

    // Expand {n,m} into n mandatory copies followed by the optional tail.
    const parts: Fragment[] = [];
    const mandatory = max === null ? min - 1 : min;
    for (let i = 0; i < mandatory; i++) parts.push(build(child));
    if (max === null) {
      parts.push(loop(child, true));
    } else {
      for (let i = min; i < max; i++) parts.push(optional(child));
    }
    return concat(parts);
  };

  const build = (node: AstNode): Fragment => {
    switch (node.type) {
      case 'Empty':
        return single(EPSILON);
      case 'Literal':
      case 'CharClass':
        return single({ kind: 'set', set: node.set });
      case 'Anchor':
        return single({ kind: 'assert', anchor: node.kind });
      case 'Group':
        return build(node.child);
      case 'Concat':
        return concat(node.parts.map(build));
      case 'Alternation': {
        const start = newState();
        const branches = node.alternatives.map(build);
        const end = newState();
        for (const b of branches) {
          connect(start, b.start);
          connect(b.end, end);
        }
        return { start, end };
      }
      case 'Repeat':
        return repeat(node.child, node.min, node.max);
    }
  };

  const root = build(ast);
  const out: NfaEdge[][] = Array.from({ length: stateCount }, () => []);
  for (const e of edges) out[e.from].push(e);
  return { stateCount, start: root.start, accept: root.end, edges, out };
}

export interface ClosureContext {
  /** Position is 0, so `^` assertions hold. */
  atStart: boolean;
  /** Position is the input length, so `$` assertions hold. */
  atEnd: boolean;
}

export type Closer = (states: Iterable<number>, ctx: ClosureContext) => number[];

/** Epsilon-closure function for one NFA; reuses its visit marks across calls. */
export function createCloser(nfa: Nfa): Closer {
  const seen = new Uint32Array(nfa.stateCount);
  let generation = 0;
  return (states, ctx) => {
    generation++;
    const found: number[] = [];
    const stack: number[] = [];
    const visit = (s: number) => {
      if (seen[s] === generation) return;
      seen[s] = generation;
      found.push(s);
      stack.push(s);
    };
    for (const s of states) visit(s);
    while (stack.length > 0) {
      for (const e of nfa.out[stack.pop()!]) {
        const { label } = e;
        if (label.kind === 'epsilon' || (label.kind === 'assert' && (label.anchor === 'start' ? ctx.atStart : ctx.atEnd))) {
          visit(e.to);
        }
      }
    }
    return Array.from(Int32Array.from(found).sort());
  };
}

/** Epsilon closure, following assertion edges only when the context satisfies them. */
export function epsilonClosure(nfa: Nfa, states: Iterable<number>, ctx: ClosureContext): number[] {
  return createCloser(nfa)(states, ctx);
}

export function hasStartAssertion(nfa: Nfa): boolean {
  return nfa.edges.some((e) => e.label.kind === 'assert' && e.label.anchor === 'start');
}

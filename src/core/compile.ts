import type { AstNode } from './ast';
import { buildDfa, minimizeDfa, MAX_DFA_STATES, type Dfa } from './dfa';
import { fullMatch, findAll, search, type Match } from './match';
import { buildNfa, MAX_NFA_STATES, type Nfa } from './nfa';
import { parse } from './parser';

export interface CompileOptions {
  maxNfaStates?: number;
  maxDfaStates?: number;
}

export interface CompileStats {
  nfaStates: number;
  nfaEdges: number;
  dfaStates: number;
  minDfaStates: number;
  /** Number of symbol classes the alphabet was partitioned into. */
  symbolClasses: number;
}

export interface Compiled {
  pattern: string;
  ast: AstNode;
  nfa: Nfa;
  dfa: Dfa;
  minDfa: Dfa;
  stats: CompileStats;
}

/** Runs the whole pipeline: pattern → AST → NFA → DFA → minimal DFA. */
export function compile(pattern: string, options: CompileOptions = {}): Compiled {
  const ast = parse(pattern);
  const nfa = buildNfa(ast, options.maxNfaStates ?? MAX_NFA_STATES);
  const dfa = buildDfa(nfa, options.maxDfaStates ?? MAX_DFA_STATES);
  const minDfa = minimizeDfa(dfa);
  return {
    pattern,
    ast,
    nfa,
    dfa,
    minDfa,
    stats: {
      nfaStates: nfa.stateCount,
      nfaEdges: nfa.edges.length,
      dfaStates: dfa.states.length,
      minDfaStates: minDfa.states.length,
      symbolClasses: dfa.alphabet.classes.length,
    },
  };
}

/** Convenience wrapper with a RegExp-like surface. */
export class Regex {
  readonly compiled: Compiled;

  constructor(pattern: string, options?: CompileOptions) {
    this.compiled = compile(pattern, options);
  }

  get source(): string {
    return this.compiled.pattern;
  }

  /** True if the entire input matches. */
  matches(input: string): boolean {
    return fullMatch(this.compiled.minDfa, input);
  }

  /** True if some substring matches. */
  test(input: string): boolean {
    return search(this.compiled.minDfa, input) !== null;
  }

  /** Leftmost-longest first match, or null. */
  exec(input: string): Match | null {
    return search(this.compiled.minDfa, input);
  }

  findAll(input: string): Match[] {
    return findAll(this.compiled.minDfa, input);
  }
}

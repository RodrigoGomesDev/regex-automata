import { CharSet, CLASSES } from './charset';
import { DEAD, type Dfa } from './dfa';
import type { Nfa, NfaLabel } from './nfa';

const NAMED: [CharSet, string][] = [
  [CLASSES.dot, '.'],
  [CLASSES.digit, '\\d'],
  [CLASSES.word, '\\w'],
  [CLASSES.space, '\\s'],
  [CLASSES.digit.complement(), '\\D'],
  [CLASSES.word.complement(), '\\W'],
  [CLASSES.space.complement(), '\\S'],
  [CharSet.ALL, 'any'],
];

const SPECIAL: Record<number, string> = {
  0x00: '\\0',
  0x09: '\\t',
  0x0a: '\\n',
  0x0b: '\\v',
  0x0c: '\\f',
  0x0d: '\\r',
  0x20: '␣',
};

const META_IN_CLASS = new Set(['\\', ']', '^', '-']);

/** Human-readable form of a single code unit, escaping invisible characters. */
export function formatCodeUnit(code: number, inClass = false): string {
  if (code in SPECIAL) return SPECIAL[code];
  if (code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0xa0)) {
    return `\\x${code.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  if (code > 0x7e && (code >= 0xd800 || CLASSES.space.has(code))) {
    return `\\u${code.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  const ch = String.fromCharCode(code);
  return inClass && META_IN_CLASS.has(ch) ? `\\${ch}` : ch;
}

function formatRanges(set: CharSet): string {
  return set.ranges
    .map(([lo, hi]) => {
      if (lo === hi) return formatCodeUnit(lo, true);
      if (hi === lo + 1) return formatCodeUnit(lo, true) + formatCodeUnit(hi, true);
      return `${formatCodeUnit(lo, true)}-${formatCodeUnit(hi, true)}`;
    })
    .join('');
}

/**
 * Compact label for a set of characters, e.g. `a`, `[a-z_]`, `\d`, `[^"]`.
 * Uses a negated class when the complement is the shorter description.
 */
export function formatCharSet(set: CharSet): string {
  if (set.isEmpty) return '∅';
  for (const [named, label] of NAMED) if (set.equals(named)) return label;
  if (set.size === 1) {
    // These would read as the "any character" class, an anchor or an epsilon edge.
    const code = set.min;
    const ch = String.fromCharCode(code);
    return ch === '.' || ch === '^' || ch === '$' ? `\\${ch}` : ch === 'ε' ? '\\u03B5' : formatCodeUnit(code);
  }

  const complement = set.complement();
  if (complement.ranges.length < set.ranges.length || complement.size < set.size / 64) {
    if (complement.size === 1) return `[^${formatCodeUnit(complement.min, true)}]`;
    return `[^${formatRanges(complement)}]`;
  }
  return `[${formatRanges(set)}]`;
}

export function formatNfaLabel(label: NfaLabel): string {
  switch (label.kind) {
    case 'epsilon':
      return 'ε';
    case 'assert':
      return label.anchor === 'start' ? '^' : '$';
    case 'set':
      return formatCharSet(label.set);
  }
}

export interface GraphEdge {
  from: number;
  to: number;
  label: string;
}

/** NFA edges with display labels; parallel edges between the same pair are merged. */
export function nfaGraphEdges(nfa: Nfa): GraphEdge[] {
  const merged = new Map<string, { from: number; to: number; labels: string[] }>();
  for (const e of nfa.edges) {
    const key = `${e.from}->${e.to}`;
    const entry = merged.get(key) ?? { from: e.from, to: e.to, labels: [] };
    entry.labels.push(formatNfaLabel(e.label));
    merged.set(key, entry);
  }
  return [...merged.values()].map(({ from, to, labels }) => ({ from, to, label: labels.join(', ') }));
}

/** DFA edges with one edge per (from, to) pair; its label covers every symbol class taking that path. */
export function dfaGraphEdges(dfa: Dfa): GraphEdge[] {
  const edges: GraphEdge[] = [];
  dfa.transitions.forEach((row, from) => {
    const byTarget = new Map<number, CharSet[]>();
    row.forEach((to, cls) => {
      if (to === DEAD) return;
      const list = byTarget.get(to) ?? [];
      list.push(dfa.alphabet.classes[cls]);
      byTarget.set(to, list);
    });
    for (const [to, sets] of byTarget) {
      edges.push({ from, to, label: formatCharSet(CharSet.union(...sets)) });
    }
  });
  return edges;
}

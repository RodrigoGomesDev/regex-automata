import dagre from '@dagrejs/dagre';
import { dfaGraphEdges, nfaGraphEdges, type Compiled, type Dfa, type GraphEdge } from '../../core';

export const NODE_RADIUS = 17;

export interface GraphNodeInput {
  id: number;
  label: string;
  accepting: boolean;
  /** Accepting only at the end of input (pattern uses `$`). */
  acceptingAtEnd: boolean;
  title: string;
}

export interface GraphModel {
  nodes: GraphNodeInput[];
  edges: GraphEdge[];
  start: number;
  /** Secondary start for searches past position 0 (only drawn when distinct). */
  searchStart: number | null;
}

export interface Point {
  x: number;
  y: number;
}

export interface LaidOutNode extends GraphNodeInput, Point {}

export interface LaidOutEdge extends GraphEdge {
  points: Point[];
  labelPos: Point;
  selfLoop: boolean;
}

export interface Layout {
  width: number;
  height: number;
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  start: number;
  searchStart: number | null;
}

const CHAR_WIDTH = 7.2;
const PADDING = 36;
const MAX_NODES = 400;
const MAX_EDGES = 600;
/** Edges beyond one per node are what make layered layout expensive. */
const MAX_EXTRA_EDGES = 150;
const MAX_LABEL = 28;
const MAX_TITLE_MEMBERS = 24;

/** False when layout would block the page for seconds and the drawing would be unreadable anyway. */
export function isDrawable({ nodes, edges }: GraphModel): boolean {
  return nodes.length <= MAX_NODES && edges.length <= MAX_EDGES && edges.length - nodes.length <= MAX_EXTRA_EDGES;
}

export const shortLabel = (label: string) => (label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label);

const listMembers = (ids: number[]) =>
  ids.length > MAX_TITLE_MEMBERS ? `${ids.slice(0, MAX_TITLE_MEMBERS).join(', ')}, …` : ids.join(', ');

export function nfaModel(compiled: Compiled): GraphModel {
  const { nfa } = compiled;
  return {
    nodes: Array.from({ length: nfa.stateCount }, (_, id) => ({
      id,
      label: String(id),
      accepting: id === nfa.accept,
      acceptingAtEnd: id === nfa.accept,
      title: id === nfa.accept ? `NFA state ${id} (accepting)` : `NFA state ${id}`,
    })),
    edges: nfaGraphEdges(nfa),
    start: nfa.start,
    searchStart: null,
  };
}

export function dfaModel(dfa: Dfa, membersLabel: string): GraphModel {
  return {
    nodes: dfa.states.map((s) => ({
      id: s.id,
      label: String(s.id),
      accepting: s.accepting,
      acceptingAtEnd: s.acceptingAtEnd,
      title: `State ${s.id} = ${membersLabel} {${listMembers(s.members)}}${
        s.accepting ? ' (accepting)' : s.acceptingAtEnd ? ' (accepting at end of input)' : ''
      }`,
    })),
    edges: dfaGraphEdges(dfa),
    start: dfa.start,
    searchStart: dfa.searchStart >= 0 && dfa.searchStart !== dfa.start ? dfa.searchStart : null,
  };
}

export function layoutGraph(model: GraphModel): Layout {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: 'LR', nodesep: 28, ranksep: 56, edgesep: 14, marginx: PADDING + 24, marginy: PADDING });
  g.setDefaultEdgeLabel(() => ({}));

  const size = NODE_RADIUS * 2;
  for (const n of model.nodes) g.setNode(String(n.id), { width: size, height: size });
  model.edges.forEach((e, i) => {
    g.setEdge(
      String(e.from),
      String(e.to),
      { width: shortLabel(e.label).length * CHAR_WIDTH + 10, height: 16, labelpos: 'c' },
      `e${i}`,
    );
  });

  dagre.layout(g);

  const nodes: LaidOutNode[] = model.nodes.map((n) => {
    const pos = g.node(String(n.id));
    return { ...n, x: pos.x, y: pos.y };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const edges: LaidOutEdge[] = model.edges.map((e, i) => {
    const info = g.edge({ v: String(e.from), w: String(e.to), name: `e${i}` });
    const from = byId.get(e.from)!;
    const to = byId.get(e.to)!;
    const selfLoop = e.from === e.to;
    const raw = (info.points ?? []).map((p: Point) => ({ x: p.x, y: p.y }));
    const points = selfLoop ? selfLoopPoints(from) : clipToCircles(raw, from, to);
    const labelPos = selfLoop
      ? { x: from.x, y: from.y - NODE_RADIUS * 2.55 }
      : { x: info.x ?? (from.x + to.x) / 2, y: info.y ?? (from.y + to.y) / 2 };
    return { ...e, points, labelPos, selfLoop };
  });

  const graph = g.graph();
  // Self loops are drawn above their node, so make sure the top has room.
  let minY = Infinity;
  for (const e of edges) if (e.selfLoop) minY = Math.min(minY, e.labelPos.y - 12);
  const shift = Number.isFinite(minY) && minY < 8 ? 8 - minY : 0;
  if (shift > 0) shiftLayout(nodes, edges, shift);

  return {
    width: Math.max(graph.width ?? 0, 2 * PADDING),
    height: Math.max((graph.height ?? 0) + shift, 2 * PADDING),
    nodes,
    edges,
    start: model.start,
    searchStart: model.searchStart,
  };
}

function shiftLayout(nodes: LaidOutNode[], edges: LaidOutEdge[], dy: number) {
  for (const n of nodes) n.y += dy;
  for (const e of edges) {
    e.labelPos.y += dy;
    for (const p of e.points) p.y += dy;
  }
}

function selfLoopPoints(n: Point): Point[] {
  const r = NODE_RADIUS;
  const a = Math.PI / 5;
  return [
    { x: n.x - r * Math.sin(a), y: n.y - r * Math.cos(a) },
    { x: n.x - r * 1.1, y: n.y - r * 2.3 },
    { x: n.x + r * 1.1, y: n.y - r * 2.3 },
    { x: n.x + r * Math.sin(a), y: n.y - r * Math.cos(a) },
  ];
}

/** Dagre clips edges to node bounding boxes; move the endpoints onto the circles instead. */
function clipToCircles(points: Point[], from: Point, to: Point): Point[] {
  if (points.length < 2) return [from, to].map((p) => ({ ...p }));
  const out = points.slice();
  out[0] = onCircle(from, out[1]);
  out[out.length - 1] = onCircle(to, out[out.length - 2]);
  return out;
}

function onCircle(center: Point, toward: Point): Point {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: center.x + (dx / len) * NODE_RADIUS, y: center.y + (dy / len) * NODE_RADIUS };
}

/** Smooth path through the points (uniform cubic B-spline, same as d3's curveBasis). */
export function basisPath(points: Point[]): string {
  if (points.length === 0) return '';
  const f = (n: number) => Math.round(n * 100) / 100;
  let d = `M${f(points[0].x)},${f(points[0].y)}`;
  if (points.length === 2) return `${d}L${f(points[1].x)},${f(points[1].y)}`;
  let [x0, y0, x1, y1] = [points[0].x, points[0].y, points[1].x, points[1].y];
  d += `L${f((5 * x0 + x1) / 6)},${f((5 * y0 + y1) / 6)}`;
  const curve = (x: number, y: number) => {
    d += `C${f((2 * x0 + x1) / 3)},${f((2 * y0 + y1) / 3)} ${f((x0 + 2 * x1) / 3)},${f((y0 + 2 * y1) / 3)} ${f(
      (x0 + 4 * x1 + x) / 6,
    )},${f((y0 + 4 * y1 + y) / 6)}`;
    [x0, y0, x1, y1] = [x1, y1, x, y];
  };
  for (let i = 2; i < points.length; i++) curve(points[i].x, points[i].y);
  curve(x1, y1);
  return `${d}L${f(x1)},${f(y1)}`;
}

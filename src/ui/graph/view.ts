export interface Point {
  x: number;
  y: number;
}

/** Pan offset and zoom factor of the graph canvas. */
export interface View {
  k: number;
  x: number;
  y: number;
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4;
const FOLLOW_MARGIN = 40;

export const clampZoom = (k: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));

/** New offset along one axis so that the graph coordinates `values` are on screen. */
function followAxis(values: number[], k: number, offset: number, size: number): number {
  const lo = Math.min(...values) * k;
  const hi = Math.max(...values) * k;
  if (lo + offset >= FOLLOW_MARGIN && hi + offset <= size - FOLLOW_MARGIN) return offset;
  // A set wider than the viewport is aligned to its first member so something stays visible.
  if (hi - lo > size - 2 * FOLLOW_MARGIN) return FOLLOW_MARGIN - lo;
  return size / 2 - (lo + hi) / 2;
}

/** Pans just enough to keep `points` visible in a `width` x `height` viewport. */
export function follow(view: View, points: readonly Point[], width: number, height: number): View {
  const x = followAxis(points.map((p) => p.x), view.k, view.x, width);
  const y = followAxis(points.map((p) => p.y), view.k, view.y, height);
  return x === view.x && y === view.y ? view : { ...view, x, y };
}

type Pair = readonly [Point, Point];

/** Applies a two-pointer gesture: zoom by the change in spread, anchored at the midpoint. */
export function pinch(view: View, before: Pair, after: Pair): View {
  const spread = ([a, b]: Pair) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const middle = ([a, b]: Pair) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const k = clampZoom(view.k * (spread(after) / spread(before)));
  const from = middle(before);
  const to = middle(after);
  const ratio = k / view.k;
  return { k, x: to.x - (from.x - view.x) * ratio, y: to.y - (from.y - view.y) * ratio };
}

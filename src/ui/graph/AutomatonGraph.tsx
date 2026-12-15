import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { basisPath, NODE_RADIUS, type Layout } from './layout';

interface Props {
  layout: Layout;
  /** States to highlight as active. */
  active: ReadonlySet<number>;
  /** Edge just taken, highlighted along with its target. */
  activeEdge: { from: number; to: number } | null;
  /** Whether the highlighted states are in an accepting configuration. */
  accepted: boolean;
}

interface View {
  k: number;
  x: number;
  y: number;
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4;
const READABLE_ZOOM = 1;
const clamp = (k: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));

export function AutomatonGraph({ layout, active, activeEdge, accepted }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);

  /**
   * `all` scales the whole graph into view. `readable` does the same but never
   * shrinks text below a legible size; wide graphs are then left-aligned and
   * the view follows the active states instead.
   */
  const fitView = useCallback(
    (mode: 'all' | 'readable') => {
      const el = containerRef.current;
      if (!el) return;
      const { clientWidth: w, clientHeight: h } = el;
      let k = clamp(Math.min(w / layout.width, h / layout.height, 1.7));
      if (mode === 'readable') k = Math.max(k, Math.min(READABLE_ZOOM, 1.7));
      const overflows = layout.width * k > w;
      setView({
        k,
        x: overflows ? 8 : (w - layout.width * k) / 2,
        y: (h - layout.height * k) / 2,
      });
    },
    [layout],
  );
  const fit = useCallback(() => fitView('all'), [fitView]);

  useLayoutEffect(() => {
    fitView('readable');
  }, [fitView]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => fitView('readable'));
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitView]);

  // Keep the active states on screen while the animation runs.
  const activeKey = [...active].join(',');
  useEffect(() => {
    const el = containerRef.current;
    if (!el || activeKey === '') return;
    const ids = new Set(activeKey.split(',').map(Number));
    const xs = layout.nodes.filter((n) => ids.has(n.id)).map((n) => n.x);
    if (xs.length === 0) return;
    const margin = 48;
    setView((v) => {
      const left = Math.min(...xs) * v.k + v.x;
      const right = Math.max(...xs) * v.k + v.x;
      if (left >= margin && right <= el.clientWidth - margin) return v;
      const center = ((Math.min(...xs) + Math.max(...xs)) / 2) * v.k;
      return { ...v, x: el.clientWidth / 2 - center };
    });
  }, [activeKey, layout]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      const k = clamp(v.k * factor);
      const ratio = k / v.k;
      return { k, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio };
    });
  }, []);

  // Plain wheel keeps scrolling the page; pinch (ctrlKey) or Ctrl/Cmd+wheel zooms.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    drag.current = { ...d, x: e.clientX, y: e.clientY };
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const endDrag = () => {
    drag.current = null;
  };

  const zoomButton = (factor: number) => {
    const el = containerRef.current;
    if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  const startNode = layout.nodes.find((n) => n.id === layout.start);
  const searchNode = layout.searchStart === null ? undefined : layout.nodes.find((n) => n.id === layout.searchStart);
  const highlight = accepted ? 'var(--color-ok)' : 'var(--color-accent)';

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      role="img"
      aria-label={`State diagram with ${layout.nodes.length} states and ${layout.edges.length} transitions`}
    >
      <svg className="absolute inset-0 h-full w-full">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,1 L10,5 L0,9 z" fill="#6b6b75" />
          </marker>
          <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,1 L10,5 L0,9 z" fill={highlight} />
          </marker>
        </defs>
        <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          {startNode && <StartArrow x={startNode.x} y={startNode.y} label="start" />}
          {searchNode && <StartArrow x={searchNode.x} y={searchNode.y} label="search" dashed />}

          {layout.edges.map((e, i) => {
            const on = activeEdge !== null && activeEdge.from === e.from && activeEdge.to === e.to;
            const isEpsilon = e.label === 'ε';
            return (
              <g key={i}>
                <path
                  d={basisPath(e.points)}
                  fill="none"
                  stroke={on ? highlight : '#4a4a55'}
                  strokeWidth={on ? 2.2 : 1.3}
                  strokeDasharray={isEpsilon ? '4 3' : undefined}
                  markerEnd={on ? 'url(#arrow-active)' : 'url(#arrow)'}
                />
                <text
                  x={e.labelPos.x}
                  y={e.labelPos.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="font-mono"
                  fontSize={12}
                  fill={on ? highlight : isEpsilon ? '#6f6f7a' : '#c9c9d1'}
                  stroke="#0b0b0d"
                  strokeWidth={4}
                  paintOrder="stroke"
                >
                  {e.label}
                </text>
              </g>
            );
          })}

          {layout.nodes.map((n) => {
            const on = active.has(n.id);
            const halfAccept = !n.accepting && n.acceptingAtEnd;
            return (
              <g key={n.id} transform={`translate(${n.x},${n.y})`}>
                <title>{n.title}</title>
                {on && <circle r={NODE_RADIUS + 7} fill={highlight} opacity={0.16} />}
                <circle
                  r={NODE_RADIUS}
                  fill={on ? highlight : '#17171c'}
                  stroke={on ? highlight : n.accepting || n.acceptingAtEnd ? '#b3a9ff' : '#5a5a66'}
                  strokeWidth={1.6}
                  style={{ transition: 'fill 160ms, stroke 160ms' }}
                />
                {(n.accepting || n.acceptingAtEnd) && (
                  <circle
                    r={NODE_RADIUS - 4}
                    fill="none"
                    stroke={on ? '#0b0b0d' : '#b3a9ff'}
                    strokeWidth={1.3}
                    strokeDasharray={halfAccept ? '3 2' : undefined}
                  />
                )}
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={12}
                  fontWeight={600}
                  className="font-mono"
                  fill={on ? '#0b0b0d' : '#ececef'}
                >
                  {n.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      <div className="absolute right-3 bottom-3 flex gap-1.5">
        <ZoomButton label="Zoom out" onClick={() => zoomButton(1 / 1.25)}>
          −
        </ZoomButton>
        <ZoomButton label="Fit to view" onClick={fit}>
          <span className="text-xs">Fit</span>
        </ZoomButton>
        <ZoomButton label="Zoom in" onClick={() => zoomButton(1.25)}>
          +
        </ZoomButton>
      </div>
    </div>
  );
}

function StartArrow({ x, y, label, dashed = false }: { x: number; y: number; label: string; dashed?: boolean }) {
  const x0 = x - NODE_RADIUS * 2.6;
  const x1 = x - NODE_RADIUS - 1;
  return (
    <g>
      <line
        x1={x0}
        y1={y}
        x2={x1}
        y2={y}
        stroke="#8b8b96"
        strokeWidth={1.4}
        strokeDasharray={dashed ? '3 3' : undefined}
        markerEnd="url(#arrow)"
      />
      <text x={x0} y={y - 8} fontSize={9.5} fill="#8b8b96" className="font-sans">
        {label}
      </text>
    </g>
  );
}

function ZoomButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-8 min-w-8 place-items-center rounded-lg border border-border bg-surface/90 px-2 text-base text-muted backdrop-blur transition hover:border-accent/60 hover:text-text"
    >
      {children}
    </button>
  );
}

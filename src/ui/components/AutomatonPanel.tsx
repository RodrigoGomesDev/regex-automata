import { useMemo } from 'react';
import { DEAD, simulateNfa, traceDfa, type Compiled } from '../../core';
import { AutomatonGraph } from '../graph/AutomatonGraph';
import { animatedInput } from '../animation';
import { dfaModel, isDrawable, layoutGraph, nfaModel } from '../graph/layout';
import { usePlayer } from '../hooks/usePlayer';
import { AstTree } from './AstTree';
import { InputTape } from './InputTape';
import { StepControls } from './StepControls';

export type TabId = 'nfa' | 'dfa' | 'min' | 'ast';

interface Props {
  compiled: Compiled;
  input: string;
  tab: TabId;
  onTabChange(tab: TabId): void;
}

export function AutomatonPanel({ compiled, input, tab, onTabChange }: Props) {
  const { stats } = compiled;
  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: 'nfa', label: 'NFA', count: stats.nfaStates },
    { id: 'dfa', label: 'DFA', count: stats.dfaStates },
    { id: 'min', label: 'Minimal DFA', count: stats.minDfaStates },
    { id: 'ast', label: 'AST' },
  ];

  const graph = useMemo(() => {
    if (tab === 'ast') return null;
    const model =
      tab === 'nfa'
        ? nfaModel(compiled)
        : tab === 'dfa'
          ? dfaModel(compiled.dfa, 'NFA states')
          : dfaModel(compiled.minDfa, 'DFA states');
    return { model, layout: isDrawable(model) ? layoutGraph(model) : null };
  }, [compiled, tab]);
  const layout = graph?.layout ?? null;

  const traced = animatedInput(input);
  const truncated = traced.length < input.length;
  const traces = useMemo(
    () => ({
      nfa: simulateNfa(compiled.nfa, traced),
      dfa: traceDfa(compiled.dfa, traced),
      min: traceDfa(compiled.minDfa, traced),
    }),
    [compiled, traced],
  );

  const player = usePlayer(traced.length + 1, `${compiled.pattern}\u0000${input}`);
  const { step } = player;
  // At the cut of a truncated input nothing is at the end yet.
  const atEnd = !truncated && step === input.length;

  let active = new Set<number>();
  let activeEdge: { from: number; to: number } | null = null;
  let stuck = false;
  let acceptingNow = false;
  if (tab === 'nfa') {
    const states = traces.nfa.steps[step].active;
    active = new Set(states);
    stuck = states.length === 0;
    acceptingNow = states.includes(compiled.nfa.accept);
  } else if (tab === 'dfa' || tab === 'min') {
    const dfa = tab === 'dfa' ? compiled.dfa : compiled.minDfa;
    const { states } = traces[tab];
    const current = states[step];
    if (current !== DEAD) {
      active = new Set([current]);
      if (step > 0 && states[step - 1] !== DEAD) activeEdge = { from: states[step - 1], to: current };
      acceptingNow = atEnd ? dfa.states[current].acceptingAtEnd : dfa.states[current].accepting;
    }
    stuck = current === DEAD;
  }
  const accepted = traces.nfa.accepted;
  const showVerdict = atEnd || stuck;

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border px-2 sm:px-3">
        <div role="tablist" aria-label="Automaton" className="-mb-px flex overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => onTabChange(t.id)}
              className={`flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-3 text-sm transition sm:px-3.5 ${
                tab === t.id ? 'border-accent text-text' : 'border-transparent text-muted hover:text-text'
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="rounded-md bg-surface-2 px-1.5 py-px font-mono text-[11px] text-muted">{t.count}</span>
              )}
            </button>
          ))}
        </div>
        <span className="hidden pr-2 text-xs text-muted lg:block">Drag to pan · Ctrl + scroll to zoom</span>
      </div>

      <div className="relative h-[340px] bg-bg/40 sm:h-[460px] lg:h-[520px]">
        {layout ? (
          <AutomatonGraph
            layout={layout}
            active={active}
            activeEdge={activeEdge}
            accepted={showVerdict && accepted}
            step={step}
          />
        ) : graph ? (
          <p className="grid h-full place-content-center px-6 text-center text-sm text-muted">
            <span className="font-mono text-text">
              {graph.model.nodes.length} states, {graph.model.edges.length} edges
            </span>
            Too large to draw. Matching and stepping still apply.
          </p>
        ) : (
          <AstTree ast={compiled.ast} pattern={compiled.pattern} />
        )}
        {layout && <Legend nfa={tab === 'nfa'} />}
      </div>

      <div className="flex flex-col gap-4 border-t border-border p-4 sm:p-5">
        <InputTape input={traced} position={step} onSeek={player.seek} />
        {truncated && (
          <p className="text-xs text-muted">
            Stepping covers the first {traced.length} of {input.length} characters.
          </p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <StepControls player={player} />
          <Status
            step={step}
            total={traced.length}
            active={tab === 'ast' ? null : [...active]}
            stuck={stuck}
            acceptingNow={acceptingNow}
            verdict={showVerdict ? accepted : null}
          />
        </div>
      </div>
    </section>
  );
}

function Legend({ nfa }: { nfa: boolean }) {
  return (
    <div className="pointer-events-none absolute top-3 left-3 hidden flex-col gap-1 rounded-lg border border-border bg-surface/85 px-3 py-2 text-[11px] text-muted backdrop-blur sm:flex">
      <span className="flex items-center gap-2">
        <svg width="14" height="14" aria-hidden="true">
          <circle cx="7" cy="7" r="6" fill="none" stroke="#b3a9ff" strokeWidth="1.3" />
          <circle cx="7" cy="7" r="3.5" fill="none" stroke="#b3a9ff" strokeWidth="1.1" />
        </svg>
        accepting
      </span>
      <span className="flex items-center gap-2">
        <svg width="14" height="14" aria-hidden="true">
          <circle cx="7" cy="7" r="6" fill="#8b7bff" />
        </svg>
        active
      </span>
      {nfa && (
        <span className="flex items-center gap-2">
          <svg width="14" height="14" aria-hidden="true">
            <line x1="0" y1="7" x2="14" y2="7" stroke="#6f6f7a" strokeDasharray="3 2" />
          </svg>
          ε-transition
        </span>
      )}
    </div>
  );
}

interface StatusProps {
  step: number;
  total: number;
  active: number[] | null;
  stuck: boolean;
  acceptingNow: boolean;
  verdict: boolean | null;
}

function Status({ step, total, active, stuck, acceptingNow, verdict }: StatusProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] sm:justify-end" aria-live="polite">
      <span className="font-mono text-muted">
        step {step}/{total}
      </span>
      {active && !stuck && (
        <span className="max-w-64 truncate font-mono text-muted" title={`{${active.join(', ')}}`}>
          {'{'}
          <span className="text-text">{active.join(', ')}</span>
          {'}'}
        </span>
      )}
      {stuck && <span className="text-bad">no active states</span>}
      {!stuck && acceptingNow && verdict === null && <span className="text-ok/80">in accepting state</span>}
      {verdict !== null && (
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            verdict ? 'bg-ok/15 text-ok' : 'bg-bad/15 text-bad'
          }`}
        >
          {verdict ? 'Accepted' : 'Rejected'}
        </span>
      )}
    </div>
  );
}

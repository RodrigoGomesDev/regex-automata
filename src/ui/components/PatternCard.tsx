import type { CompileResult } from '../hooks/useCompiled';
import { Card } from './Card';

interface Props {
  pattern: string;
  onChange(pattern: string): void;
  result: CompileResult;
}

export function PatternCard({ pattern, onChange, result }: Props) {
  const error = result.ok ? null : result;
  const stats = result.ok ? <Stats result={result} /> : null;
  return (
    <Card title="Pattern">
      <label className="sr-only" htmlFor="pattern">
        Regular expression
      </label>
      <div
        className={`flex items-center rounded-lg border bg-bg font-mono text-[15px] transition focus-within:border-accent/70 ${
          error ? 'border-bad/60' : 'border-border'
        }`}
      >
        <span className="pl-3 text-muted select-none">/</span>
        <input
          id="pattern"
          value={pattern}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="w-full min-w-0 bg-transparent px-1.5 py-2.5 outline-none"
          placeholder="(a|b)*abb"
          aria-invalid={error !== null}
          aria-describedby="pattern-status"
        />
        <span className="pr-3 text-muted select-none">/</span>
      </div>

      <div id="pattern-status" className="mt-3 min-h-10 text-sm" aria-live="polite">
        {error ? <ErrorView pattern={pattern} error={error} /> : stats}
      </div>
    </Card>
  );
}

function ErrorView({ pattern, error }: { pattern: string; error: Extract<CompileResult, { ok: false }> }) {
  return (
    <div>
      {error.position !== null && (
        <pre className="overflow-x-auto font-mono text-[13px] leading-5">
          <span className="text-text">{pattern || ' '}</span>
          {'\n'}
          <span className="text-bad">{' '.repeat(error.position) + '^'.repeat(Math.max(1, error.length))}</span>
        </pre>
      )}
      <p className="mt-1 text-bad">
        {error.message}
        {error.position !== null && <span className="text-muted"> (position {error.position})</span>}
      </p>
    </div>
  );
}

function Stats({ result }: { result: Extract<CompileResult, { ok: true }> }) {
  const { stats } = result.compiled;
  const items = [
    ['NFA', stats.nfaStates],
    ['DFA', stats.dfaStates],
    ['minimal', stats.minDfaStates],
  ] as const;
  return (
    <div className="font-mono text-[13px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map(([label, value], i) => (
          <span key={label} className="flex items-center gap-2">
            {i > 0 && <span className="text-muted">→</span>}
            <span>
              <span className="text-muted">{label}</span> <span className="font-semibold text-text">{value}</span>
            </span>
          </span>
        ))}
        <span className="text-muted">states</span>
      </div>
      <div className="mt-1 font-sans text-xs text-muted">
        {stats.symbolClasses} symbol {stats.symbolClasses === 1 ? 'class' : 'classes'} · {stats.nfaEdges} NFA
        transitions
      </div>
    </div>
  );
}

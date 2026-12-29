import { useDeferredValue, useMemo } from 'react';
import { compareDfas, RegexError, type Compiled, type Comparison, type Relation } from '../../core';
import { useCompiled } from '../hooks/useCompiled';
import { Card } from './Card';

interface Props {
  compiled: Compiled | null;
  other: string;
  onChange(other: string): void;
  /** Loads a witness string as the test string. */
  onPick(input: string): void;
}

const VERDICTS: Record<Relation, string> = {
  equivalent: 'Same language',
  subset: 'Pattern is a strict subset',
  superset: 'Pattern is a strict superset',
  disjoint: 'Disjoint',
  overlap: 'Partial overlap',
};

const MAX_SHOWN = 40;

export function CompareCard({ compiled, other, onChange, onPick }: Props) {
  const deferred = useDeferredValue(other);
  const second = useCompiled(deferred);
  const result = useMemo((): Comparison | string | null => {
    if (!compiled || deferred === '') return null;
    if (!second.ok) {
      return second.position === null ? second.message : `${second.message} (position ${second.position})`;
    }
    try {
      return compareDfas(compiled.minDfa, second.compiled.minDfa);
    } catch (error) {
      if (error instanceof RegexError) return error.message;
      throw error;
    }
  }, [compiled, deferred, second]);

  const verdict = result !== null && typeof result !== 'string' ? result : null;

  return (
    <Card
      title="Compare"
      aside={
        verdict && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              verdict.relation === 'equivalent' ? 'bg-ok/10 text-ok' : 'bg-surface-2 text-muted'
            }`}
          >
            {VERDICTS[verdict.relation]}
          </span>
        )
      }
    >
      <label className="sr-only" htmlFor="other-pattern">
        Second regular expression
      </label>
      <div className="flex items-center rounded-lg border border-border bg-bg font-mono text-[15px] focus-within:border-accent/70">
        <span className="pl-3 text-muted select-none">/</span>
        <input
          id="other-pattern"
          value={other}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="w-full min-w-0 bg-transparent px-1.5 py-2.5 outline-none"
          placeholder="second pattern"
        />
        <span className="pr-3 text-muted select-none">/</span>
      </div>

      <div className="mt-3 text-sm" aria-live="polite">
        {result === null && <p className="text-xs text-muted">Full-match languages, with shortest witnesses.</p>}
        {typeof result === 'string' && <p className="text-bad">{result}</p>}
        {verdict && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5">
            <Witness label="only first" value={verdict.onlyA} onPick={onPick} />
            <Witness label="only second" value={verdict.onlyB} onPick={onPick} />
            <Witness label="both" value={verdict.both} onPick={onPick} />
          </dl>
        )}
      </div>
    </Card>
  );
}

function Witness({ label, value, onPick }: { label: string; value: string | null; onPick(input: string): void }) {
  const quoted = value === null ? '' : JSON.stringify(value);
  return (
    <>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="min-w-0">
        {value === null ? (
          <span className="text-xs text-muted">none</span>
        ) : (
          <button
            type="button"
            onClick={() => onPick(value)}
            title="Use as test string"
            className="max-w-full truncate rounded-md border border-border px-2 py-0.5 font-mono text-[13px] hover:border-accent/60"
          >
            {quoted.length > MAX_SHOWN ? `${quoted.slice(0, MAX_SHOWN)}… (${value.length})` : quoted}
          </button>
        )}
      </dd>
    </>
  );
}

import { useDeferredValue, useState } from 'react';
import { AutomatonPanel, type TabId } from './components/AutomatonPanel';
import { CompareCard } from './components/CompareCard';
import { Examples } from './components/Examples';
import { Header } from './components/Header';
import { PatternCard } from './components/PatternCard';
import { TestStringCard } from './components/TestStringCard';
import { EXAMPLES } from './examples';
import { useCompiled } from './hooks/useCompiled';
import { useHashState } from './hooks/useHashState';

export function App() {
  const [{ pattern, input, other }, setState] = useHashState({ ...EXAMPLES[0], other: '' });
  const [tab, setTab] = useState<TabId>('min');

  const deferredPattern = useDeferredValue(pattern);
  const result = useCompiled(deferredPattern);
  // Keep showing the last good automaton while the pattern is invalid.
  const [lastGood, setLastGood] = useState(result.ok ? result.compiled : null);
  if (result.ok && result.compiled !== lastGood) setLastGood(result.compiled);
  const compiled = result.ok ? result.compiled : lastGood;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px] flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Header />

      {/* On small screens the automaton comes right after the inputs; on large screens it spans the right column. */}
      <main className="grid items-start gap-5 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr]">
        <PatternCard pattern={pattern} onChange={(p) => setState((s) => ({ ...s, pattern: p }))} result={result} />
        <TestStringCard
          input={input}
          onChange={(value) => setState((s) => ({ ...s, input: value }))}
          compiled={result.ok ? result.compiled : null}
        />

        <div className="min-w-0 lg:col-start-2 lg:row-span-4 lg:row-start-1">
          {compiled ? (
            <div className={result.ok ? '' : 'opacity-50 transition-opacity'}>
              <AutomatonPanel compiled={compiled} input={input} tab={tab} onTabChange={setTab} />
            </div>
          ) : (
            <div className="grid h-80 place-items-center rounded-xl border border-border bg-surface text-sm text-muted">
              Fix the pattern to see its automata.
            </div>
          )}
        </div>

        <CompareCard
          compiled={result.ok ? result.compiled : null}
          other={other}
          onChange={(value) => setState((s) => ({ ...s, other: value }))}
          onPick={(value) => setState((s) => ({ ...s, input: value }))}
        />
        <Examples
          current={pattern}
          onSelect={(ex) => setState((s) => ({ ...s, pattern: ex.pattern, input: ex.input }))}
        />
      </main>

      <footer className="mt-auto border-t border-border pt-5 text-xs text-muted">
        Hand-written lexer, parser, Thompson construction, subset construction and Hopcroft minimization. MIT licensed.
      </footer>
    </div>
  );
}

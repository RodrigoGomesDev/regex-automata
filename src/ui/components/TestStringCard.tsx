import { Fragment, useMemo } from 'react';
import { findAll, fullMatch, type Compiled, type Match } from '../../core';
import { Card } from './Card';

interface Props {
  input: string;
  onChange(input: string): void;
  compiled: Compiled | null;
}

export function TestStringCard({ input, onChange, compiled }: Props) {
  const result = useMemo(() => {
    if (!compiled) return null;
    return { matches: findAll(compiled.minDfa, input), full: fullMatch(compiled.minDfa, input) };
  }, [compiled, input]);

  const nonEmpty = result?.matches.filter((m) => m.end > m.start).length ?? 0;

  return (
    <Card
      title="Test string"
      aside={
        result && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              result.full ? 'bg-ok/10 text-ok' : 'bg-surface-2 text-muted'
            }`}
          >
            {result.full ? 'full match' : 'no full match'}
          </span>
        )
      }
    >
      <label className="sr-only" htmlFor="test-input">
        Test string
      </label>
      <textarea
        id="test-input"
        value={input}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        spellCheck={false}
        className="w-full resize-y rounded-lg border border-border bg-bg px-3 py-2.5 font-mono text-[14px] outline-none focus:border-accent/70"
        placeholder="Type something to match"
      />

      {result && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs text-muted">
            {nonEmpty} {nonEmpty === 1 ? 'match' : 'matches'}
            <span className="hidden sm:inline"> · leftmost-longest</span>
          </div>
          <Highlighted input={input} matches={result.matches} />
        </div>
      )}
    </Card>
  );
}

function Highlighted({ input, matches }: { input: string; matches: Match[] }) {
  const pieces: { text: string; match: boolean; key: string }[] = [];
  let pos = 0;
  for (const m of matches) {
    if (m.end === m.start) continue;
    if (m.start > pos) pieces.push({ text: input.slice(pos, m.start), match: false, key: `t${pos}` });
    pieces.push({ text: m.text, match: true, key: `m${m.start}` });
    pos = m.end;
  }
  if (pos < input.length) pieces.push({ text: input.slice(pos), match: false, key: `t${pos}` });

  return (
    <div className="max-h-60 min-h-10 overflow-y-auto rounded-lg bg-bg/60 px-3 py-2.5 font-mono text-[14px] leading-7 break-all whitespace-pre-wrap">
      {input.length === 0 && <span className="text-muted italic">empty string</span>}
      {pieces.map((p) => (
        <Fragment key={p.key}>
          {p.match ? (
            <mark className="rounded bg-accent/25 px-0.5 text-text ring-1 ring-accent/50">{p.text}</mark>
          ) : (
            <span className="text-muted">{p.text}</span>
          )}
        </Fragment>
      ))}
    </div>
  );
}

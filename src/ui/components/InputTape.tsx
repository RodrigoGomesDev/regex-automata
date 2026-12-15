import { useEffect, useRef } from 'react';
import { formatCodeUnit } from '../../core';

interface Props {
  input: string;
  /** Number of characters consumed. */
  position: number;
  onSeek(position: number): void;
}

/** The input as a tape of cells; the last consumed character is highlighted. */
export function InputTape({ input, position, onSeek }: Props) {
  const containerRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const cell = containerRef.current?.querySelector<HTMLElement>('[data-current="true"]');
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [position]);

  if (input.length === 0) {
    return <p className="text-sm text-muted">Empty input: the start state alone decides acceptance.</p>;
  }

  return (
    <ol ref={containerRef} className="flex gap-1 overflow-x-auto pb-1" aria-label="Input tape">
      {input.split('').map((ch, i) => {
        const consumed = i < position;
        const current = i === position - 1;
        return (
          <li key={i}>
            <button
              type="button"
              data-current={current}
              onClick={() => onSeek(i + 1)}
              title={`Jump to after character ${i + 1}`}
              className={`grid h-9 min-w-8 place-items-center rounded-md border px-1.5 font-mono text-[14px] transition ${
                current
                  ? 'border-accent bg-accent text-bg'
                  : consumed
                    ? 'border-accent/30 bg-accent-soft text-text'
                    : 'border-border bg-bg text-muted hover:border-accent/50'
              }`}
            >
              {formatCodeUnit(ch.charCodeAt(0))}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

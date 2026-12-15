import type { ReactNode } from 'react';
import type { Player } from '../hooks/usePlayer';

const SPEEDS = [0.5, 1, 2, 4, 8];

export function StepControls({ player }: { player: Player }) {
  const { step, last, playing } = player;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <IconButton label="Reset" onClick={player.reset} disabled={step === 0 && !playing}>
        <path d="M4 4v6h6M4.5 10A8 8 0 1 1 6 16" />
      </IconButton>
      <IconButton label="Step back" onClick={player.prev} disabled={step === 0}>
        <path d="M15 5l-7 7 7 7" />
      </IconButton>
      <button
        type="button"
        onClick={player.toggle}
        disabled={last === 0}
        aria-label={playing ? 'Pause' : 'Play'}
        className="flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-bg transition hover:brightness-110 disabled:opacity-40"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M6 4l14 8-14 8z" />}
        </svg>
        {playing ? 'Pause' : 'Play'}
      </button>
      <IconButton label="Step forward" onClick={player.next} disabled={step >= last}>
        <path d="M9 5l7 7-7 7" />
      </IconButton>
      <label className="ml-1 flex items-center gap-2 text-xs text-muted">
        Speed
        <select
          value={player.speed}
          onChange={(e) => player.setSpeed(Number(e.target.value))}
          className="rounded-md border border-border bg-bg px-1.5 py-1 font-mono text-text outline-none focus:border-accent/70"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted transition hover:border-accent/60 hover:text-text disabled:opacity-35 disabled:hover:border-border disabled:hover:text-muted"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </button>
  );
}

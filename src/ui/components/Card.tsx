import type { ReactNode } from 'react';

interface CardProps {
  title?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Card({ title, aside, className = '', children }: CardProps) {
  return (
    <section className={`rounded-xl border border-border bg-surface ${className}`}>
      {(title || aside) && (
        <header className="flex items-center justify-between gap-3 px-5 pt-4">
          {title && <h2 className="text-xs font-semibold tracking-wider text-muted uppercase">{title}</h2>}
          {aside}
        </header>
      )}
      <div className="p-5 pt-3">{children}</div>
    </section>
  );
}

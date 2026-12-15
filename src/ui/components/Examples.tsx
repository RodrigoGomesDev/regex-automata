import { EXAMPLES, type Example } from '../examples';
import { Card } from './Card';

interface Props {
  current: string;
  onSelect(example: Example): void;
}

export function Examples({ current, onSelect }: Props) {
  return (
    <Card title="Examples">
      <ul className="flex flex-wrap gap-2">
        {EXAMPLES.map((ex) => {
          const selected = ex.pattern === current;
          return (
            <li key={ex.name}>
              <button
                type="button"
                onClick={() => onSelect(ex)}
                title={ex.pattern}
                aria-pressed={selected}
                className={`rounded-lg border px-3 py-1.5 text-left text-[13px] transition ${
                  selected
                    ? 'border-accent/70 bg-accent-soft text-text'
                    : 'border-border text-muted hover:border-accent/50 hover:text-text'
                }`}
              >
                {ex.name}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

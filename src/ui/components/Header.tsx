const LINKS = [
  { label: 'GitHub', href: 'https://github.com/RodrigoGomesDev/regex-automata' },
  { label: 'Author', href: 'https://rodrigogomesdev-com.vercel.app' },
];

export function Header() {
  return (
    <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
          <Logo />
          regex-automata
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-muted">
          Compile regular expressions into NFA, DFA and minimal DFA, then watch them match step by step.
        </p>
      </div>
      <nav className="flex gap-2">
        {LINKS.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-border px-3.5 py-1.5 text-sm text-muted transition hover:border-accent/60 hover:text-text"
          >
            {link.label}
          </a>
        ))}
      </nav>
    </header>
  );
}

function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="10" cy="16" r="6" fill="none" stroke="#8b7bff" strokeWidth="2" />
      <circle cx="23" cy="16" r="6" fill="none" stroke="#8b7bff" strokeWidth="2" />
      <circle cx="23" cy="16" r="3" fill="#8b7bff" />
    </svg>
  );
}

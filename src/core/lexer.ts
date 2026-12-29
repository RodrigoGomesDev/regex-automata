import { CharSet, CLASSES } from './charset';
import { RegexSyntaxError } from './errors';

export const MAX_REPEAT = 1000;

interface Span {
  /** Inclusive start offset in the pattern. */
  start: number;
  /** Exclusive end offset in the pattern. */
  end: number;
}

export type Token =
  | (Span & { kind: 'atom'; atom: 'literal' | 'class' | 'dot'; set: CharSet; raw: string })
  | (Span & { kind: 'alt' })
  | (Span & { kind: 'groupOpen'; capturing: boolean; name?: string })
  | (Span & { kind: 'groupClose' })
  | (Span & { kind: 'quantifier'; min: number; max: number | null; raw: string })
  | (Span & { kind: 'anchor'; anchor: 'start' | 'end' })
  | (Span & { kind: 'eof' });

const CLASS_ESCAPES: Record<string, CharSet> = {
  d: CLASSES.digit,
  D: CLASSES.digit.complement(),
  w: CLASSES.word,
  W: CLASSES.word.complement(),
  s: CLASSES.space,
  S: CLASSES.space.complement(),
};

const CONTROL_ESCAPES: Record<string, number> = {
  n: 0x0a,
  r: 0x0d,
  t: 0x09,
  v: 0x0b,
  f: 0x0c,
};

const HEX = /^[0-9a-fA-F]+$/;

type Escape = { set: CharSet; isClass: boolean; end: number };

/**
 * Converts a pattern into a flat token stream. Character classes are resolved
 * here (they are lexical in regex syntax), so the parser only sees atoms.
 */
export function tokenize(pattern: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  const atom = (atomKind: 'literal' | 'class' | 'dot', set: CharSet, start: number, end: number) => {
    tokens.push({ kind: 'atom', atom: atomKind, set, start, end, raw: pattern.slice(start, end) });
  };

  while (i < pattern.length) {
    const start = i;
    const ch = pattern[i];
    switch (ch) {
      case '|':
        tokens.push({ kind: 'alt', start, end: ++i });
        break;
      case '^':
        tokens.push({ kind: 'anchor', anchor: 'start', start, end: ++i });
        break;
      case '$':
        tokens.push({ kind: 'anchor', anchor: 'end', start, end: ++i });
        break;
      case '.':
        atom('dot', CLASSES.dot, start, ++i);
        break;
      case ')':
        tokens.push({ kind: 'groupClose', start, end: ++i });
        break;
      case '(':
        i = lexGroupOpen(pattern, i, tokens);
        break;
      case '[': {
        const { set, end } = lexClass(pattern, i);
        atom('class', set, start, end);
        i = end;
        break;
      }
      case '\\': {
        const esc = lexEscape(pattern, i, false);
        atom(esc.isClass ? 'class' : 'literal', esc.set, start, esc.end);
        i = esc.end;
        break;
      }
      case '*':
      case '+':
      case '?': {
        const min = ch === '+' ? 1 : 0;
        const max = ch === '?' ? 1 : null;
        i = pushQuantifier(pattern, tokens, start, i + 1, min, max);
        break;
      }
      case '{': {
        const q = lexBraces(pattern, i);
        if (!q) {
          throw new RegexSyntaxError("Incomplete quantifier (escape '{' as '\\{' to match it literally)", start);
        }
        i = pushQuantifier(pattern, tokens, start, q.end, q.min, q.max);
        break;
      }
      default:
        atom('literal', CharSet.of(pattern.charCodeAt(i)), start, ++i);
    }
  }

  tokens.push({ kind: 'eof', start: pattern.length, end: pattern.length });
  return tokens;
}

function pushQuantifier(
  pattern: string,
  tokens: Token[],
  start: number,
  end: number,
  min: number,
  max: number | null,
): number {
  if (pattern[end] === '?') {
    throw new RegexSyntaxError('Lazy quantifiers are not supported (DFA matching is always greedy/longest)', end);
  }
  tokens.push({ kind: 'quantifier', min, max, start, end, raw: pattern.slice(start, end) });
  return end;
}

function lexBraces(pattern: string, start: number): { min: number; max: number | null; end: number } | null {
  const m = /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(start));
  if (!m) return null;
  const min = Number(m[1]);
  const max = m[2] === undefined ? min : m[3] === '' ? null : Number(m[3]);
  const end = start + m[0].length;
  if (min > MAX_REPEAT || (max !== null && max > MAX_REPEAT)) {
    throw new RegexSyntaxError(`Repetition count exceeds the limit of ${MAX_REPEAT}`, start, end - start);
  }
  if (max !== null && max < min) {
    throw new RegexSyntaxError('Numbers out of order in {} quantifier', start, end - start);
  }
  return { min, max, end };
}

function lexGroupOpen(pattern: string, start: number, tokens: Token[]): number {
  if (pattern[start + 1] !== '?') {
    tokens.push({ kind: 'groupOpen', capturing: true, start, end: start + 1 });
    return start + 1;
  }
  const rest = pattern.slice(start + 2);
  if (rest.startsWith(':')) {
    tokens.push({ kind: 'groupOpen', capturing: false, start, end: start + 3 });
    return start + 3;
  }
  if (rest.startsWith('=') || rest.startsWith('!') || rest.startsWith('<=') || rest.startsWith('<!')) {
    throw new RegexSyntaxError('Lookaround assertions are not supported', start, 3);
  }
  const named = /^<([A-Za-z_$][\w$]*)>/.exec(rest);
  if (named) {
    const end = start + 2 + named[0].length;
    tokens.push({ kind: 'groupOpen', capturing: true, name: named[1], start, end });
    return end;
  }
  throw new RegexSyntaxError('Invalid group', start, 2);
}

/** Lexes an escape sequence starting at the backslash. */
function lexEscape(pattern: string, start: number, inClass: boolean): Escape {
  const c = pattern[start + 1];
  if (c === undefined) throw new RegexSyntaxError('Pattern may not end with a backslash', start);
  const end = start + 2;

  if (c in CLASS_ESCAPES) return { set: CLASS_ESCAPES[c], isClass: true, end };
  if (c in CONTROL_ESCAPES) return { set: CharSet.of(CONTROL_ESCAPES[c]), isClass: false, end };

  switch (c) {
    case '0':
      if (/[0-9]/.test(pattern[end] ?? '')) {
        throw new RegexSyntaxError('Octal escapes are not supported', start, 3);
      }
      return { set: CharSet.of(0), isClass: false, end };
    case 'x':
    case 'u': {
      const digits = c === 'x' ? 2 : 4;
      const hex = pattern.slice(end, end + digits);
      if (hex.length !== digits || !HEX.test(hex)) {
        const what = c === 'x' ? 'hexadecimal' : 'Unicode';
        throw new RegexSyntaxError(`Invalid ${what} escape (expected \\${c} followed by ${digits} hex digits)`, start, 2);
      }
      return { set: CharSet.of(parseInt(hex, 16)), isClass: false, end: end + digits };
    }
    case 'c': {
      const letter = pattern[end];
      if (letter === undefined || !/[A-Za-z]/.test(letter)) {
        throw new RegexSyntaxError('Invalid control escape (expected \\c followed by a letter)', start, 2);
      }
      return { set: CharSet.of(letter.charCodeAt(0) % 32), isClass: false, end: end + 1 };
    }
    case 'b':
      if (inClass) return { set: CharSet.of(0x08), isClass: false, end };
      throw new RegexSyntaxError('Word boundary assertions (\\b, \\B) are not supported', start, 2);
    case 'B':
      throw new RegexSyntaxError('Word boundary assertions (\\b, \\B) are not supported', start, 2);
    case 'k':
      throw new RegexSyntaxError('Backreferences are not supported', start, 2);
    case 'p':
    case 'P':
      throw new RegexSyntaxError('Unicode property escapes are not supported', start, 2);
  }

  if (/[1-9]/.test(c)) throw new RegexSyntaxError('Backreferences are not supported', start, 2);
  if (/[A-Za-z]/.test(c)) throw new RegexSyntaxError(`Unknown escape '\\${c}'`, start, 2);
  return { set: CharSet.of(pattern.charCodeAt(start + 1)), isClass: false, end };
}

/** Lexes a bracket expression such as `[a-z_]` or `[^\d]` starting at '['. */
function lexClass(pattern: string, start: number): { set: CharSet; end: number } {
  let i = start + 1;
  const negated = pattern[i] === '^';
  if (negated) i++;
  const parts: CharSet[] = [];

  const readMember = (): Escape => {
    if (pattern[i] === '\\') return lexEscape(pattern, i, true);
    return { set: CharSet.of(pattern.charCodeAt(i)), isClass: false, end: i + 1 };
  };

  while (i < pattern.length && pattern[i] !== ']') {
    const memberStart = i;
    const lo = readMember();
    i = lo.end;
    const isRange = pattern[i] === '-' && i + 1 < pattern.length && pattern[i + 1] !== ']';
    if (!isRange) {
      parts.push(lo.set);
      continue;
    }
    i++;
    const hi = readMember();
    i = hi.end;
    if (lo.isClass || hi.isClass) {
      throw new RegexSyntaxError('Invalid range in character class (a class escape cannot be a range bound)', memberStart, i - memberStart);
    }
    if (lo.set.min > hi.set.min) {
      throw new RegexSyntaxError('Range out of order in character class', memberStart, i - memberStart);
    }
    parts.push(CharSet.range(lo.set.min, hi.set.min));
  }

  if (i >= pattern.length) throw new RegexSyntaxError('Unterminated character class', start);
  // Not CharSet.union(...parts): spreading a very long class overflows the call stack.
  const set = CharSet.fromRanges(parts.flatMap((p) => p.ranges));
  return { set: negated ? set.complement() : set, end: i + 1 };
}

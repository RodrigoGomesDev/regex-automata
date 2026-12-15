/** Base class for every error raised by the engine. */
export class RegexError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** The pattern is not valid in the supported syntax. `position` is a 0-based index into the pattern. */
export class RegexSyntaxError extends RegexError {
  readonly position: number;
  readonly length: number;
  readonly reason: string;

  constructor(reason: string, position: number, length = 1) {
    super(`${reason} at position ${position}`);
    this.reason = reason;
    this.position = position;
    this.length = Math.max(1, length);
  }
}

/** The pattern is valid but compiling it would exceed a safety limit (e.g. DFA state explosion). */
export class RegexLimitError extends RegexError {
  readonly limit: number;

  constructor(message: string, limit: number) {
    super(message);
    this.limit = limit;
  }
}

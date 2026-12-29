import type { AstNode } from './ast';
import { RegexSyntaxError } from './errors';
import { tokenize, type Token } from './lexer';

/** Bounds recursion in the parser, the NFA builder and the AST view. */
export const MAX_DEPTH = 500;

/**
 * Recursive-descent parser.
 *
 *   alternation := concat ('|' concat)*
 *   concat      := repeat*
 *   repeat      := atom quantifier?
 *   atom        := literal | class | '.' | anchor | '(' alternation ')'
 */
export function parse(pattern: string): AstNode {
  return new Parser(tokenize(pattern)).parseRoot();
}

class Parser {
  private pos = 0;
  private depth = 0;
  private readonly tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private next(): Token {
    return this.tokens[this.pos++];
  }

  parseRoot(): AstNode {
    const node = this.parseAlternation();
    const tok = this.peek();
    if (tok.kind === 'groupClose') throw new RegexSyntaxError("Unmatched ')'", tok.start);
    return node;
  }

  private parseAlternation(): AstNode {
    const start = this.peek().start;
    const alternatives = [this.parseConcat()];
    while (this.peek().kind === 'alt') {
      this.next();
      alternatives.push(this.parseConcat());
    }
    if (alternatives.length === 1) return alternatives[0];
    return { type: 'Alternation', alternatives, start, end: alternatives[alternatives.length - 1].end };
  }

  private parseConcat(): AstNode {
    const start = this.peek().start;
    const parts: AstNode[] = [];
    for (;;) {
      const kind = this.peek().kind;
      if (kind === 'alt' || kind === 'groupClose' || kind === 'eof') break;
      parts.push(this.parseRepeat());
    }
    if (parts.length === 0) return { type: 'Empty', start, end: start };
    if (parts.length === 1) return parts[0];
    return { type: 'Concat', parts, start, end: parts[parts.length - 1].end };
  }

  private parseRepeat(): AstNode {
    const atom = this.parseAtom();
    const tok = this.peek();
    if (tok.kind !== 'quantifier') return atom;
    this.next();
    if (atom.type === 'Anchor') throw new RegexSyntaxError('Nothing to repeat (anchors cannot be quantified)', tok.start, tok.end - tok.start);
    const after = this.peek();
    if (after.kind === 'quantifier') {
      throw new RegexSyntaxError('Nothing to repeat (quantifier follows another quantifier)', after.start, after.end - after.start);
    }
    return { type: 'Repeat', child: atom, min: tok.min, max: tok.max, start: atom.start, end: tok.end };
  }

  private parseAtom(): AstNode {
    const tok = this.next();
    switch (tok.kind) {
      case 'atom':
        return tok.atom === 'literal'
          ? { type: 'Literal', set: tok.set, raw: tok.raw, start: tok.start, end: tok.end }
          : { type: 'CharClass', set: tok.set, raw: tok.raw, start: tok.start, end: tok.end };
      case 'anchor':
        return { type: 'Anchor', kind: tok.anchor, start: tok.start, end: tok.end };
      case 'groupOpen': {
        if (++this.depth > MAX_DEPTH) {
          throw new RegexSyntaxError(`Groups are nested more than ${MAX_DEPTH} deep`, tok.start, tok.end - tok.start);
        }
        const child = this.parseAlternation();
        this.depth--;
        const close = this.next();
        if (close.kind !== 'groupClose') {
          throw new RegexSyntaxError('Unterminated group (missing closing parenthesis)', tok.start, tok.end - tok.start);
        }
        return { type: 'Group', child, capturing: tok.capturing, name: tok.name, start: tok.start, end: close.end };
      }
      case 'quantifier':
        throw new RegexSyntaxError('Nothing to repeat', tok.start, tok.end - tok.start);
      default:
        // parseConcat only calls us for atom-starting tokens.
        throw new RegexSyntaxError('Unexpected token', tok.start);
    }
  }
}

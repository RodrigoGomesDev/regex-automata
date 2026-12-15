import { describe, expect, it } from 'vitest';
import { childrenOf, printAst } from '../ast';
import { RegexSyntaxError } from '../errors';
import { parse } from '../parser';

const tree = (pattern: string) => printAst(parse(pattern));

describe('parse', () => {
  it('parses a single literal without wrapping it', () => {
    expect(parse('a')).toMatchObject({ type: 'Literal', raw: 'a', start: 0, end: 1 });
  });

  it('parses the empty pattern as Empty', () => {
    expect(parse('')).toMatchObject({ type: 'Empty' });
  });

  it('gives concatenation higher precedence than alternation', () => {
    expect(tree('ab|c')).toBe(['Alternation', '  Concat', '    Literal a', '    Literal b', '  Literal c'].join('\n'));
  });

  it('binds quantifiers tighter than concatenation', () => {
    expect(tree('ab*')).toBe(['Concat', '  Literal a', '  Repeat {0,∞}', '    Literal b'].join('\n'));
  });

  it('parses groups and quantified groups', () => {
    expect(tree('(?:ab)+')).toBe(
      ['Repeat {1,∞}', '  Group (non-capturing)', '    Concat', '      Literal a', '      Literal b'].join('\n'),
    );
  });

  it('keeps named groups', () => {
    expect(parse('(?<d>x)')).toMatchObject({ type: 'Group', name: 'd', capturing: true });
  });

  it('parses empty alternatives', () => {
    const node = parse('a|');
    expect(node.type).toBe('Alternation');
    expect(childrenOf(node).map((n) => n.type)).toEqual(['Literal', 'Empty']);
  });

  it('parses anchors and classes', () => {
    expect(tree('^[a-z]\\d.$')).toBe(
      ['Concat', '  Anchor ^', '  CharClass [a-z]', '  CharClass \\d', '  CharClass .', '  Anchor $'].join('\n'),
    );
  });

  it('records bounded repetition and its span', () => {
    expect(parse('x{2,3}')).toMatchObject({ type: 'Repeat', min: 2, max: 3, start: 0, end: 6 });
  });

  it('parses nested groups', () => {
    expect(tree('((a))')).toBe(['Group', '  Group', '    Literal a'].join('\n'));
  });

  describe('errors', () => {
    it.each([
      ['*a', 'Nothing to repeat', 0],
      ['a|+', 'Nothing to repeat', 2],
      ['(*)', 'Nothing to repeat', 1],
      ['a**', 'Nothing to repeat (quantifier follows another quantifier)', 2],
      ['a{2}+', 'Nothing to repeat (quantifier follows another quantifier)', 4],
      ['^*', 'Nothing to repeat (anchors cannot be quantified)', 1],
      ['(ab', 'Unterminated group (missing closing parenthesis)', 0],
      ['a(?:b(c)', 'Unterminated group (missing closing parenthesis)', 1],
      ['ab)', "Unmatched ')'", 2],
    ])('rejects %s', (pattern, reason, position) => {
      let error: unknown;
      try {
        parse(pattern);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(RegexSyntaxError);
      expect(error).toMatchObject({ reason, position });
    });
  });
});

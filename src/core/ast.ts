import type { CharSet } from './charset';

export interface Span {
  start: number;
  end: number;
}

export type AstNode =
  | (Span & { type: 'Empty' })
  | (Span & { type: 'Literal'; set: CharSet; raw: string })
  | (Span & { type: 'CharClass'; set: CharSet; raw: string })
  | (Span & { type: 'Concat'; parts: AstNode[] })
  | (Span & { type: 'Alternation'; alternatives: AstNode[] })
  | (Span & { type: 'Repeat'; child: AstNode; min: number; max: number | null })
  | (Span & { type: 'Group'; child: AstNode; capturing: boolean; name?: string })
  | (Span & { type: 'Anchor'; kind: 'start' | 'end' });

export type AstType = AstNode['type'];

/** One-line description of a node, without its children. */
export function describeNode(node: AstNode): string {
  switch (node.type) {
    case 'Empty':
      return 'Empty';
    case 'Literal':
      return `Literal ${node.raw}`;
    case 'CharClass':
      return `CharClass ${node.raw}`;
    case 'Concat':
      return 'Concat';
    case 'Alternation':
      return 'Alternation';
    case 'Repeat':
      return `Repeat {${node.min},${node.max ?? '∞'}}`;
    case 'Group':
      return node.capturing ? (node.name ? `Group <${node.name}>` : 'Group') : 'Group (non-capturing)';
    case 'Anchor':
      return node.kind === 'start' ? 'Anchor ^' : 'Anchor $';
  }
}

export function childrenOf(node: AstNode): AstNode[] {
  switch (node.type) {
    case 'Concat':
      return node.parts;
    case 'Alternation':
      return node.alternatives;
    case 'Repeat':
    case 'Group':
      return [node.child];
    default:
      return [];
  }
}

/** Renders the tree as indented text, handy for debugging and snapshot-style tests. */
export function printAst(node: AstNode, indent = ''): string {
  const lines = [indent + describeNode(node)];
  for (const child of childrenOf(node)) lines.push(printAst(child, indent + '  '));
  return lines.join('\n');
}

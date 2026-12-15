import { childrenOf, describeNode, type AstNode } from '../../core';

export function AstTree({ ast, pattern }: { ast: AstNode; pattern: string }) {
  return (
    <div className="h-full overflow-auto p-5 font-mono text-[13px] leading-6">
      <Node node={ast} pattern={pattern} />
    </div>
  );
}

function Node({ node, pattern }: { node: AstNode; pattern: string }) {
  const children = childrenOf(node);
  const [kind, ...rest] = describeNode(node).split(' ');
  const source = pattern.slice(node.start, node.end);
  return (
    <div>
      <div className="flex items-baseline gap-2 whitespace-nowrap">
        <span className="font-semibold text-accent">{kind}</span>
        {rest.length > 0 && <span className="text-text">{rest.join(' ')}</span>}
        {children.length > 0 && source && <span className="text-muted">{source}</span>}
      </div>
      {children.length > 0 && (
        <div className="ml-1.5 border-l border-border pl-4">
          {children.map((child, i) => (
            <Node key={i} node={child} pattern={pattern} />
          ))}
        </div>
      )}
    </div>
  );
}

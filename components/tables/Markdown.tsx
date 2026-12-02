import { Fragment } from 'react';
import { parseMarkdown, type Inline } from '@/lib/tables';

function InlineNodes({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'b':
            return <strong key={i}>{n.v}</strong>;
          case 'i':
            return <em key={i}>{n.v}</em>;
          case 'code':
            return <code key={i}>{n.v}</code>;
          case 'link':
            return (
              <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                {n.v}
              </a>
            );
          default:
            return <Fragment key={i}>{n.v}</Fragment>;
        }
      })}
    </>
  );
}

// A row description, rendered from the markdown subset in lib/tables.ts as
// React elements (never as HTML). `onToggle` ticks a "- [ ]" item.
export function Markdown({ source, onToggle }: { source: string; onToggle?: (line: number) => void }) {
  return (
    <div className="tb-md">
      {parseMarkdown(source).map((b, i) => {
        switch (b.t) {
          case 'h': {
            const H = (`h${b.level + 2}` as 'h3' | 'h4' | 'h5');
            return (
              <H key={i} className={`tb-md-h${b.level}`}>
                <InlineNodes nodes={b.inline} />
              </H>
            );
          }
          case 'p':
            return (
              <p key={i}>
                <InlineNodes nodes={b.inline} />
              </p>
            );
          case 'quote':
            return (
              <blockquote key={i}>
                <InlineNodes nodes={b.inline} />
              </blockquote>
            );
          case 'hr':
            return <hr key={i} />;
          case 'ol':
            return (
              <ol key={i}>
                {b.items.map((it) => (
                  <li key={it.line}>
                    <InlineNodes nodes={it.inline} />
                  </li>
                ))}
              </ol>
            );
          case 'ul':
            return (
              <ul key={i} className={b.items.some((it) => it.checked !== undefined) ? 'tb-md-tasks' : undefined}>
                {b.items.map((it) => (
                  <li key={it.line} className={it.checked ? 'is-done' : undefined}>
                    {it.checked !== undefined && (
                      <input
                        type="checkbox"
                        checked={it.checked}
                        disabled={!onToggle}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => onToggle?.(it.line)}
                      />
                    )}
                    <span>
                      <InlineNodes nodes={it.inline} />
                    </span>
                  </li>
                ))}
              </ul>
            );
        }
      })}
    </div>
  );
}

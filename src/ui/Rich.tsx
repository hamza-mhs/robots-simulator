import { Fragment, type ReactNode } from 'react';
import type { Block } from '../content/types';

/** Tiny inline formatter: **bold** and `code`. */
export function inline(s: string): ReactNode {
  const parts = s.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong>
      : p.length > 2 && p.startsWith('*') && p.endsWith('*') ? <em key={i}>{p.slice(1, -1)}</em>
      : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code>
      : <Fragment key={i}>{p}</Fragment>,
  );
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="rich">
      {blocks.map((b, i) => {
        if (typeof b === 'string') return <p key={i}>{inline(b)}</p>;
        if ('h' in b) return <h3 key={i}>{b.h}</h3>;
        if ('why' in b) return (
          <aside key={i} className="why">
            <div className="why-tag">Why · {b.title ?? 'the reason behind it'}</div>
            <p>{inline(b.why)}</p>
          </aside>
        );
        if ('warn' in b) return <aside key={i} className="warn"><div className="why-tag">Watch out</div><p>{inline(b.warn)}</p></aside>;
        if ('list' in b) {
          const L = b.ordered ? 'ol' : 'ul';
          return <L key={i}>{b.list.map((x, j) => <li key={j}>{inline(x)}</li>)}</L>;
        }
        if ('eq' in b) return <div key={i} className="eq"><pre>{b.eq}</pre>{b.note && <span>{inline(b.note)}</span>}</div>;
        if ('code' in b) return <pre key={i} className="codeblock"><code>{b.code}</code></pre>;
        if ('table' in b) return (
          <div key={i} className="tbl-wrap">
            <table className="tbl">
              <thead><tr>{b.table[0].map((h, j) => <th key={j}>{h}</th>)}</tr></thead>
              <tbody>{b.table.slice(1).map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
        return null;
      })}
    </div>
  );
}

'use client';

import { useMemo, useRef, useState } from 'react';
import { Avatar } from '@/components/brand/Avatar';
import { childrenOf, doneProp, doneValue, isDone, LIMITS, progressOf, type Row } from '@/lib/tables';
import { formatDate } from './Cell';
import { useTable } from './TableContext';

// "2/4" with a bar: a row's subtasks, counting those in a done option. Only
// the count when no column says what done is; nothing without subtasks.
export function ProgressPill({ row }: { row: Row }) {
  const { table, t } = useTable();
  const kids = useMemo(() => childrenOf(table.rows, row.id), [table.rows, row.id]);
  if (!kids.length) return null;
  const p = progressOf(kids, doneProp(table.properties));
  if (!p.counted) return <span className="tb-prog num" title={t.sub.title}>{t.sub.count(p.total)}</span>;
  return (
    <span className="tb-prog num" title={t.sub.title} data-full={p.done === p.total || undefined}>
      <span className="tb-prog-bar" aria-hidden="true">
        <span style={{ width: `${(p.done / p.total) * 100}%` }} />
      </span>
      {p.done}/{p.total}
    </span>
  );
}

// "↳ Parent title" above a subtask shown on its own (cards, filtered views).
export function ParentLine({ row, onOpen }: { row: Row; onOpen?: (id: string) => void }) {
  const { table, t } = useTable();
  const parent = row.parentId ? table.rows.find((r) => r.id === row.parentId) : null;
  if (!parent) return null;
  const label = parent.title || t.untitled;
  return onOpen ? (
    <button type="button" className="tb-parent" onClick={() => onOpen(parent.id)} title={t.sub.parent}>
      ↳ {label}
    </button>
  ) : (
    <span className="tb-parent" title={t.sub.parent}>↳ {label}</span>
  );
}

// The subtask list in the row panel (Linear-like): tick, title, owner, date;
// type below and press Enter to add one after another.
export function SubtaskList({ row, onGo }: { row: Row; onGo: (id: string) => void }) {
  const { table, ops, t, f, today, memberById } = useTable();
  const kids = childrenOf(table.rows, row.id);
  const status = doneProp(table.properties);
  const person = table.properties.find((p) => p.type === 'person');
  const date = table.properties.find((p) => p.type === 'date');
  const p = progressOf(kids, status);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const add = async () => {
    const title = draft.trim();
    if (!title || busy) return;
    setBusy(true);
    const r = await ops.addRow({ title: title.slice(0, LIMITS.text), parentId: row.id });
    setBusy(false);
    if (r) setDraft('');
    input.current?.focus();
  };

  return (
    <section className="tb-subs" aria-label={t.sub.title}>
      <h3 className="tb-subs-h">
        {t.sub.title}
        {kids.length > 0 && p.counted && (
          <span className="tb-subs-bar" aria-hidden="true">
            <span style={{ width: `${(p.done / p.total) * 100}%` }} />
          </span>
        )}
        {kids.length > 0 && <span className="num">{p.counted ? `${p.done}/${p.total}` : p.total}</span>}
      </h3>
      {kids.length > 0 && (
        <ul className="tb-subs-list">
          {kids.map((k) => {
            const done = isDone(k, status);
            const who = person ? ((k.values[person.id] as string[] | undefined) ?? []) : [];
            const when = date ? (k.values[date.id] as string | undefined) : undefined;
            return (
              <li key={k.id} className={`tb-subrow ${done ? 'is-done' : ''}`}>
                {status ? (
                  <button
                    type="button"
                    className="tb-check-btn"
                    role="checkbox"
                    aria-checked={done}
                    aria-label={k.title || t.untitled}
                    onClick={() => ops.setCell(k.id, status.id, doneValue(status, !done))}
                  >
                    <span className="tb-check" data-on={done || undefined} aria-hidden="true">{done ? '✓' : ''}</span>
                  </button>
                ) : (
                  <span className="tb-subrow-dot" aria-hidden="true">↳</span>
                )}
                <button type="button" className="tb-subrow-title" onClick={() => onGo(k.id)}>
                  {k.title || <span className="tb-untitled">{t.untitled}</span>}
                </button>
                <span className="tb-subrow-who">
                  {who.map((id) => {
                    const m = memberById.get(id);
                    return m ? <Avatar key={id} name={m.name} src={m.image} className="tb-av" /> : null;
                  })}
                </span>
                <span className="tb-subrow-when num">{when ? formatDate(when, f, today) : ''}</span>
              </li>
            );
          })}
        </ul>
      )}
      <input
        ref={input}
        className="tb-subs-add"
        value={draft}
        placeholder={t.sub.addHint}
        aria-label={t.sub.add}
        maxLength={LIMITS.text}
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void add();
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setDraft('');
            input.current?.blur();
          }
        }}
      />
    </section>
  );
}

// "Make subtask of…": the top-level rows that can take this row, searchable.
export function ParentPicker({ row, onPick }: { row: Row; onPick: (parentId: string) => void }) {
  const { table, t } = useTable();
  const [q, setQ] = useState('');
  const query = q.trim().toLocaleLowerCase('tr');
  const options = table.rows
    .filter((r) => r.id !== row.id && r.parentId === null && r.id !== row.parentId)
    .filter((r) => (r.title || t.untitled).toLocaleLowerCase('tr').includes(query))
    .slice(0, 50);
  return (
    <div className="tb-pick">
      <p className="tb-menu-title">{t.sub.pickParent}</p>
      <input className="tb-pick-q" autoFocus value={q} placeholder={t.sub.find} aria-label={t.sub.pickParent} onChange={(e) => setQ(e.target.value)} />
      <ul className="tb-pick-list">
        {options.map((r) => (
          <li key={r.id}>
            <button type="button" className="tb-pick-item" onClick={() => onPick(r.id)}>
              <span className="tb-text">{r.title || t.untitled}</span>
            </button>
          </li>
        ))}
        {options.length === 0 && <li className="tb-pick-none">{t.pick.none}</li>}
      </ul>
    </div>
  );
}

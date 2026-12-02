'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { searchAction } from '@/app/(app)/tables/actions';
import { messages, type Locale } from '@/lib/i18n';
import type { SidebarWorkspace } from '@/lib/sidebar';
import type { RowHit } from '@/lib/tablesData';

export const PALETTE_EVENT = 'activate:search';

type Item = { key: string; group: 'pages' | 'people' | 'tables' | 'rows'; label: string; hint?: string; icon?: string; href: string };

const norm = (s: string) => s.toLocaleLowerCase('tr');

// ⌘K: jump to a page, a person, a table or a table row in this workspace.
// Pages, people and tables are matched here; row titles are searched on the
// server as you type.
export function CommandPalette({ ws, locale }: { ws: SidebarWorkspace; locale: Locale }) {
  const t = messages(locale);
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<RowHit[]>([]);
  const [index, setIndex] = useState(0);
  const w = `w=${encodeURIComponent(ws.id)}`;

  // Every opening starts empty.
  const reset = () => {
    setQ('');
    setRows([]);
    setIndex(0);
  };

  useEffect(() => {
    const show = () => {
      reset();
      setOpen(true);
    };
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        reset();
        setOpen((o) => !o);
      }
    };
    window.addEventListener(PALETTE_EVENT, show);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener(PALETTE_EVENT, show);
      window.removeEventListener('keydown', key);
    };
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  // Row titles from the server, a moment after typing stops.
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return setRows([]);
    let live = true;
    const timer = setTimeout(() => {
      searchAction(ws.id, query)
        .then((r) => live && setRows(r))
        .catch(() => {});
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, ws.id]);

  const items = useMemo<Item[]>(() => {
    const query = norm(q.trim());
    const match = (s: string) => !query || norm(s).includes(query);
    const pages: Item[] = [
      { key: 'p-today', group: 'pages', label: t.shell.today, href: `/?${w}`, icon: '◷' },
      { key: 'p-office', group: 'pages', label: t.shell.office, href: `/office-hours?${w}`, icon: '▦' },
      ...(ws.me ? [{ key: 'p-me', group: 'pages' as const, label: t.shell.me, href: `/users/${ws.me}?${w}`, icon: '◉' }] : []),
      { key: 'p-tables', group: 'pages', label: t.shell.tables, href: `/tables?${w}`, icon: '▤' },
    ];
    const people: Item[] = ws.people.map((p) => ({ key: `u-${p.id}`, group: 'people', label: p.name, hint: p.active ? t.shell.activeNow : undefined, href: `/users/${p.id}?${w}`, icon: p.active ? '●' : '○' }));
    const tables: Item[] = ws.tables.map((tb) => ({ key: `t-${tb.id}`, group: 'tables', label: tb.name, icon: tb.icon || '📄', href: `/tables/${tb.id}?${w}` }));
    const found: Item[] = rows.map((r) => ({ key: `r-${r.id}`, group: 'rows', label: r.title || t.tables.untitled, hint: r.tableName, icon: r.icon || '📄', href: `/tables/${r.tableId}?${w}&r=${r.id}` }));
    return [...pages.filter((i) => match(i.label)), ...people.filter((i) => match(i.label)).slice(0, query ? 8 : 5), ...tables.filter((i) => match(i.label)), ...found];
  }, [q, rows, ws, w, t]);

  useEffect(() => setIndex((i) => Math.min(i, Math.max(0, items.length - 1))), [items.length]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    setOpen(false);
    reset();
    router.push(item.href);
  };

  const groups: Item['group'][] = ['pages', 'people', 'tables', 'rows'];
  const label = { pages: t.palette.pages, people: t.palette.people, tables: t.shell.tables, rows: t.palette.rows };

  return (
    <dialog ref={ref} className="cmdk" aria-label={t.palette.label} onClose={() => {
        setOpen(false);
        reset();
      }} onClick={(e) => e.target === ref.current && setOpen(false)}>
      <div className="cmdk-box">
        <input
          ref={input}
          className="cmdk-q"
          value={q}
          placeholder={t.palette.placeholder}
          aria-label={t.palette.label}
          role="combobox"
          aria-expanded="true"
          aria-controls="cmdk-list"
          aria-activedescendant={items[index] ? `cmdk-${items[index].key}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setIndex((i) => Math.min(items.length - 1, i + 1));
            else if (e.key === 'ArrowUp') setIndex((i) => Math.max(0, i - 1));
            else if (e.key === 'Enter') go(items[index]);
            else return;
            e.preventDefault();
          }}
        />
        <ul id="cmdk-list" className="cmdk-list" role="listbox">
          {groups.map((g) => {
            const list = items.filter((i) => i.group === g);
            if (!list.length) return null;
            return (
              <li key={g} role="presentation">
                <p className="cmdk-group">{label[g]}</p>
                <ul role="presentation">
                  {list.map((item) => {
                    const i = items.indexOf(item);
                    return (
                      <li
                        key={item.key}
                        id={`cmdk-${item.key}`}
                        role="option"
                        aria-selected={i === index}
                        className="cmdk-item"
                        onMouseMove={() => setIndex(i)}
                        onClick={() => go(item)}
                      >
                        <span className="cmdk-icon" aria-hidden="true">{item.icon}</span>
                        <span className="cmdk-label">{item.label}</span>
                        {item.hint && <span className="cmdk-hint">{item.hint}</span>}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
          {items.length === 0 && <li className="cmdk-none">{t.palette.none}</li>}
        </ul>
        <p className="cmdk-foot">{t.palette.keys}</p>
      </div>
    </dialog>
  );
}

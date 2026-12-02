'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';
import { deleteTableAction } from '@/app/(app)/tables/actions';
import type { Locale } from '@/lib/i18n';
import { applyView, LIMITS, type CellValue, type Property, type ViewConfig } from '@/lib/tables';
import type { Member, TableData } from '@/lib/tablesData';
import { BoardView } from './BoardView';
import { CalendarView } from './CalendarView';
import { useConfirm } from './Confirm';
import { GridView } from './GridView';
import { Popover } from './Popover';
import { RowPanel } from './RowPanel';
import { TableProvider, useTable } from './TableContext';
import { ViewBar } from './ViewBar';

export function TableApp(props: { initial: TableData; members: Member[]; me: string | null; today: string; locale: Locale }) {
  return (
    <TableProvider {...props}>
      <TableScreen />
    </TableProvider>
  );
}

// A new row starts with what the view filters for, so it does not vanish from
// the view it was added in ("Durum is Yapılıyor" → status Yapılıyor).
function valuesFromFilters(config: ViewConfig, props: Property[], me: string | null, today: string): Record<string, CellValue> {
  const out: Record<string, CellValue> = {};
  for (const f of config.filters) {
    const p = props.find((x) => x.id === f.prop);
    if (!p) continue;
    const first = Array.isArray(f.value) ? f.value[0] : undefined;
    if (f.op === 'is' && first) out[p.id] = p.type === 'select' ? first : [first];
    else if (f.op === 'me' && me) out[p.id] = [me];
    else if (f.op === 'checked') out[p.id] = true;
    else if ((f.op === 'upcoming' || f.op === 'this_week') && p.type === 'date') out[p.id] = today;
  }
  return out;
}

function setParam(key: string, value: string | null, push = false) {
  const u = new URL(window.location.href);
  if (value) u.searchParams.set(key, value);
  else u.searchParams.delete(key);
  window.history[push ? 'pushState' : 'replaceState'](null, '', u);
}

function TableScreen() {
  const { table, ops, me, today, names } = useTable();
  const params = useSearchParams();
  const view = table.views.find((v) => v.id === params.get('v')) ?? table.views[0]!;
  const rowId = params.get('r');
  const [search, setSearch] = useState('');
  const [newTitleFor, setNewTitleFor] = useState<string | null>(null);

  const rows = useMemo(
    () => applyView(table.rows, table.properties, view.config, { me, today, search, names }),
    [table.rows, table.properties, view.config, me, today, search, names]
  );
  const open = table.rows.find((r) => r.id === rowId) ?? null;

  const openRow = useCallback((id: string) => setParam('r', id, !new URL(window.location.href).searchParams.get('r')), []);
  const closeRow = useCallback(() => setParam('r', null), []);

  const newRow = async (values?: Record<string, CellValue>, parentId?: string) => {
    setSearch('');
    const r = await ops.addRow({ values: { ...valuesFromFilters(view.config, table.properties, me, today), ...values }, parentId });
    if (!r) return;
    if (view.layout === 'table' && !values) setNewTitleFor(r.id);
    else openRow(r.id);
  };

  return (
    <div className="tb-screen">
      <TableHeader />
      <ViewBar view={view} onSwitch={(id) => setParam('v', id)} search={search} onSearch={setSearch} onNew={() => void newRow()} />
      {view.layout === 'table' && (
        <GridView
          rows={rows}
          view={view}
          onOpen={openRow}
          onNew={() => void newRow()}
          onNewSub={(parentId) => void newRow(undefined, parentId)}
          newTitleFor={newTitleFor}
          clearNewTitle={() => setNewTitleFor(null)}
        />
      )}
      {view.layout === 'board' && <BoardView rows={rows} view={view} onOpen={openRow} onNew={(v) => void newRow(v)} />}
      {view.layout === 'calendar' && <CalendarView rows={rows} view={view} onOpen={openRow} onNew={(v) => void newRow(v)} />}
      {open && <RowPanel row={open} order={rows.map((r) => r.id)} onClose={closeRow} onGo={(id) => setParam('r', id)} />}
      <Toasts />
    </div>
  );
}

const ICONS = ['✅', '🗓️', '📄', '📌', '🚀', '🎯', '📣', '🎬', '✍️', '💡', '🐞', '📊', '🧪', '🤝', '📚', '🎨', '🛠️', '🔥', '⭐', '🗂️'];

function TableHeader() {
  const { table, ops, t } = useTable();
  const router = useRouter();
  const params = useSearchParams();
  const [name, setName] = useState(table.name);
  const [desc, setDesc] = useState(table.description ?? '');
  const [pop, setPop] = useState<'icon' | 'menu' | null>(null);
  const iconBtn = useRef<HTMLButtonElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const { dialog, ask } = useConfirm({ cancel: t.table.cancel, confirm: t.table.confirm });
  const w = params.get('w');
  const back = `/tables${w ? `?w=${encodeURIComponent(w)}` : ''}`;

  return (
    <header className="ph tb-head">
      <div className="ph-main">
        <div className="ph-kicker">
          <Link href={back}>{t.table.back}</Link>
        </div>
        <div className="ph-row">
          <button type="button" ref={iconBtn} className="tb-head-icon" aria-label={t.table.icon} onClick={() => setPop(pop === 'icon' ? null : 'icon')}>
            {table.icon || '📄'}
          </button>
          <input
            className="ph-title keep-case tb-head-name"
            value={name}
            maxLength={LIMITS.name}
            aria-label={t.table.name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              const n = name.replace(/\s+/g, ' ').trim();
              if (!n) setName(table.name);
              else if (n !== table.name) ops.updateTable({ name: n });
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </div>
        <input
          className="tb-head-desc"
          value={desc}
          placeholder={t.table.description}
          maxLength={LIMITS.description}
          aria-label={t.table.description}
          onChange={(e) => setDesc(e.target.value)}
          onBlur={() => desc.trim() !== (table.description ?? '') && ops.updateTable({ description: desc.trim() || null })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </div>
      {table.canDelete && (
        <div className="ph-actions">
          <button type="button" ref={menuBtn} className="tb-more tb-head-menu" aria-label={t.table.menu} aria-haspopup="menu" onClick={() => setPop(pop === 'menu' ? null : 'menu')}>
            ⋯
          </button>
        </div>
      )}
      {pop === 'icon' && (
        <Popover anchor={iconBtn.current} onClose={() => setPop(null)} label={t.table.icon}>
          <div className="tb-icons">
            {ICONS.map((i) => (
              <button
                key={i}
                type="button"
                className="tb-icons-btn"
                aria-pressed={table.icon === i}
                onClick={() => {
                  setPop(null);
                  ops.updateTable({ icon: i });
                }}
              >
                {i}
              </button>
            ))}
          </div>
        </Popover>
      )}
      {pop === 'menu' && (
        <Popover anchor={menuBtn.current} onClose={() => setPop(null)} align="end" label={t.table.menu}>
          <ul className="tb-menu" role="menu">
            <li>
              <button
                type="button"
                role="menuitem"
                className="tb-menu-item tb-menu-danger"
                onClick={async () => {
                  setPop(null);
                  if (!(await ask(t.table.removeTitle(table.name), t.table.removeBody))) return;
                  const r = await deleteTableAction(table.id);
                  if (r.ok) router.push(back);
                  else ops.toast(t.errors[r.error] ?? t.errors.invalid);
                }}
              >
                × {t.table.remove}
              </button>
            </li>
          </ul>
        </Popover>
      )}
      {dialog}
    </header>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useTable();
  if (!toasts.length) return null;
  return (
    <div className="tb-toasts" role="status" aria-live="polite">
      {toasts.map((x) => (
        <div key={x.id} className="tb-toast">
          <span>{x.text}</span>
          {x.action && (
            <button
              type="button"
              className="tb-toast-act"
              onClick={() => {
                x.action!.run();
                dismissToast(x.id);
              }}
            >
              {x.action.label}
            </button>
          )}
          <button type="button" className="tb-toast-x" aria-label="×" onClick={() => dismissToast(x.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

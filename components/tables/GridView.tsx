'use client';

import { useRef, useState } from 'react';
import { TITLE, type Property, type PropertyType, type Row, type View } from '@/lib/tables';
import { CellEdit } from './Cell';
import { TypeIcon } from './icons';
import { Popover } from './Popover';
import { freshName, positionAt, PropertyMenu, TypePicker } from './PropertyMenu';
import { useTable } from './TableContext';
import { RowMenu } from './RowMenu';

const DEFAULT_WIDTH: Record<PropertyType | 'title', number> = {
  title: 280,
  text: 220,
  number: 120,
  select: 170,
  multi_select: 220,
  person: 200,
  date: 150,
  checkbox: 96,
  url: 200,
};

export const visibleProps = (props: Property[], view: View) => props.filter((p) => !view.config.hidden.includes(p.id));

// The spreadsheet view: a header per column (menu, resize, drag to re-order),
// a row per item. Arrow keys move between cells, Enter edits.
export function GridView({
  rows,
  view,
  onOpen,
  onNew,
  newTitleFor,
  clearNewTitle,
}: {
  rows: Row[];
  view: View;
  onOpen: (rowId: string) => void;
  onNew: () => void;
  newTitleFor: string | null; // a row just added: its title starts in edit mode
  clearNewTitle: () => void;
}) {
  const { table, ops, t } = useTable();
  const props = visibleProps(table.properties, view);
  const [menu, setMenu] = useState<{ id: string; el: HTMLElement } | null>(null);
  const [live, setLive] = useState<Record<string, number>>({});
  const [dragCol, setDragCol] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  const width = (id: string, type: PropertyType | 'title') => live[id] ?? view.config.widths[id] ?? DEFAULT_WIDTH[type];
  const total = width(TITLE, 'title') + props.reduce((s, p) => s + width(p.id, p.type), 0) + 48;

  const resize = (id: string, type: PropertyType | 'title') => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const start = e.clientX;
    const from = width(id, type);
    let w = from;
    const move = (ev: PointerEvent) => {
      w = Math.max(80, Math.min(800, from + ev.clientX - start));
      setLive((l) => ({ ...l, [id]: w }));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setLive((l) => {
        const rest = { ...l };
        delete rest[id];
        return rest;
      });
      if (w !== from) ops.updateView(view.id, { ...view.config, widths: { ...view.config.widths, [id]: Math.round(w) } });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    if (Number.isNaN(r) || Number.isNaN(c)) return;
    const d = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    const next = wrap.current?.querySelector<HTMLElement>(`[data-r="${r + d[0]}"][data-c="${c + d[1]}"]`);
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  const sortMark = (id: string) => {
    const s = view.config.sort.find((x) => x.prop === id);
    return s ? <span className="tb-th-sort" aria-hidden="true">{s.dir === 'asc' ? '↑' : '↓'}</span> : null;
  };

  const header = (id: string, name: string, type: PropertyType | 'title') => (
    <th
      key={id}
      scope="col"
      className={`tb-th ${dragCol && dragCol !== id ? 'is-drop' : ''}`}
      onDragOver={(e) => {
        if (dragCol && id !== TITLE) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (dragCol && dragCol !== id && id !== TITLE) void ops.updateProperty(dragCol, { position: positionAt(table.properties, dragCol, id) });
        setDragCol(null);
      }}
    >
      <button
        type="button"
        className="tb-th-btn"
        aria-haspopup="dialog"
        draggable={id !== TITLE}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', id);
          setDragCol(id);
        }}
        onDragEnd={() => setDragCol(null)}
        onClick={(e) => setMenu(menu?.id === id ? null : { id, el: e.currentTarget })}
      >
        <TypeIcon type={type} />
        <span className="tb-th-name">{name}</span>
        {sortMark(id)}
      </button>
      <span className="tb-resize" onPointerDown={resize(id, type)} aria-hidden="true" />
    </th>
  );

  const titleTh = header(TITLE, t.titleCol, 'title');
  const menuProp = menu && menu.id !== TITLE && menu.id !== '+' ? table.properties.find((p) => p.id === menu.id) ?? null : null;

  return (
    <div className="tb-gridbox">
      <div className="tb-gridwrap" ref={wrap} onKeyDown={onKeyDown}>
        <table className="tb-grid" style={{ width: total }}>
          <colgroup>
            <col style={{ width: width(TITLE, 'title') }} />
            {props.map((p) => (
              <col key={p.id} style={{ width: width(p.id, p.type) }} />
            ))}
            <col style={{ width: 48 }} />
          </colgroup>
          <thead>
            <tr>
              {titleTh}
              {props.map((p) => header(p.id, p.name, p.type))}
              <th className="tb-th tb-th-add">
                <button type="button" className="tb-th-btn" aria-label={t.prop.add} title={t.prop.add} onClick={(e) => setMenu({ id: '+', el: e.currentTarget })}>
                  +
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={row.id} className="tb-tr">
                <td className="tb-td tb-td-title">
                  <TitleCell
                    row={row}
                    r={ri}
                    startEditing={newTitleFor === row.id}
                    onEdited={clearNewTitle}
                    onOpen={() => onOpen(row.id)}
                  />
                </td>
                {props.map((p, ci) => (
                  <td key={p.id} className={`tb-td tb-td-${p.type}`}>
                    <CellEdit rowId={row.id} prop={p} value={row.values[p.id]} place="grid" r={ri} c={ci + 1} />
                  </td>
                ))}
                <td className="tb-td tb-td-end" />
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="tb-addrow" onClick={onNew}>
          + {t.addRow}
        </button>
      </div>
      <p className="tb-count num">{t.count(rows.length)}</p>
      {menu && (
        <Popover anchor={menu.el} onClose={() => setMenu(null)} label={t.prop.name} className="tb-pmenu">
          {menu.id === '+' ? (
            <TypePicker
              onPick={(type) => {
                setMenu(null);
                void ops.addProperty(type, freshName(t.types[type], table.properties.map((p) => p.name)));
              }}
            />
          ) : (
            <PropertyMenu key={menu.id} prop={menuProp} view={view} onClose={() => setMenu(null)} />
          )}
        </Popover>
      )}
    </div>
  );
}

function TitleCell({ row, r, startEditing, onEdited, onOpen }: { row: Row; r: number; startEditing: boolean; onEdited: () => void; onOpen: () => void }) {
  const { ops, t } = useTable();
  const [editing, setEditing] = useState(startEditing);
  const [draft, setDraft] = useState(row.title);
  const btn = useRef<HTMLButtonElement>(null);
  const done = useRef(false);

  if (editing) {
    const finish = (save: boolean, down = false) => {
      if (done.current) return;
      done.current = true;
      setEditing(false);
      onEdited();
      if (save && draft.trim() !== row.title) ops.setTitle(row.id, draft.slice(0, 2000));
      requestAnimationFrame(() => {
        const below = down ? document.querySelector<HTMLElement>(`[data-r="${r + 1}"][data-c="0"]`) : null;
        (below ?? btn.current)?.focus();
      });
    };
    return (
      <input
        className="tb-input tb-input-title"
        autoFocus
        value={draft}
        aria-label={t.titleCol}
        maxLength={2000}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
          } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            finish(true, true);
          }
        }}
      />
    );
  }

  return (
    <div className="tb-title">
      <button
        type="button"
        ref={btn}
        className="tb-cell tb-cell-title"
        data-r={r}
        data-c={0}
        onClick={() => {
          done.current = false;
          setDraft(row.title);
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            done.current = false;
            setDraft(row.title);
            setEditing(true);
          } else if (e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
      >
        {row.title ? <span className="tb-title-text">{row.title}</span> : <span className="tb-untitled">{t.untitled}</span>}
        {row.body && <span className="tb-has-body" aria-hidden="true">¶</span>}
      </button>
      <span className="tb-title-acts">
        <button type="button" className="tb-open" onClick={onOpen}>
          {t.open}
        </button>
        <RowMenu row={row} onOpen={onOpen} />
      </span>
    </div>
  );
}

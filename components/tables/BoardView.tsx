'use client';

import { useState } from 'react';
import { groupForBoard, positionBetween, type CellValue, type Property, type Row, type View } from '@/lib/tables';
import { CellView, Tag } from './Cell';
import { visibleProps } from './GridView';
import { RowMenu } from './RowMenu';
import { ParentLine, ProgressPill } from './Subtasks';
import { useTable } from './TableContext';

// A card: the title and the filled-in columns the view shows.
export function Card({
  row,
  props,
  onOpen,
  draggable,
  onDragStart,
  onDragEnd,
  extraMenu,
  dragging,
  dense = false,
}: {
  row: Row;
  props: Property[];
  onOpen: () => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: () => void;
  extraMenu?: Parameters<typeof RowMenu>[0]['extra'];
  dragging?: boolean;
  dense?: boolean; // a calendar day: only tags and faces
}) {
  const { t } = useTable();
  const filled = props.filter((p) => {
    const v = row.values[p.id];
    if (dense && !['select', 'multi_select', 'person'].includes(p.type)) return false;
    return v != null && v !== '' && !(Array.isArray(v) && !v.length) && p.type !== 'checkbox';
  });
  return (
    <article
      className={`tb-card ${dragging ? 'is-dragging' : ''} ${dense ? 'is-dense' : ''}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      data-row={row.id}
    >
      <ParentLine row={row} />
      <button type="button" className="tb-card-open" onClick={onOpen}>
        <span className="tb-card-title">{row.title || <span className="tb-untitled">{t.untitled}</span>}</span>
      </button>
      <ProgressPill row={row} />
      {filled.length > 0 && (
        <div className="tb-card-props">
          {filled.map((p) => (
            <span key={p.id} className="tb-card-prop" title={p.name}>
              <CellView prop={p} value={row.values[p.id]} compact />
            </span>
          ))}
        </div>
      )}
      <span className="tb-card-more">
        <RowMenu row={row} onOpen={onOpen} extra={extraMenu} />
      </span>
    </article>
  );
}

// No column to group or place by: pick one, or make one.
export function NeedProp({ view, kind }: { view: View; kind: 'board' | 'calendar' }) {
  const { table, ops, t } = useTable();
  const candidates = table.properties.filter((p) => (kind === 'board' ? p.type === 'select' || p.type === 'multi_select' : p.type === 'date'));
  const key = kind === 'board' ? 'groupBy' : 'dateProp';
  const make = async () => {
    if (kind === 'board') {
      const p = await ops.addProperty('select', t.board.status);
      if (!p) return;
      const o = t.templates.tasks.options;
      await ops.updateProperty(p.id, {
        options: [
          { id: 'todo', name: o.todo, color: 'grey' },
          { id: 'doing', name: o.doing, color: 'blue' },
          { id: 'done', name: o.done, color: 'green' },
        ],
      });
      ops.updateView(view.id, { ...view.config, groupBy: p.id });
    } else {
      const p = await ops.addProperty('date', t.calendar.date);
      if (p) ops.updateView(view.id, { ...view.config, dateProp: p.id });
    }
  };
  return (
    <div className="tb-need">
      <p>{kind === 'board' ? t.board.needSelect : t.calendar.needDate}</p>
      <div className="tb-need-acts">
        {candidates.map((p) => (
          <button key={p.id} type="button" className="btn btn-ghost" onClick={() => ops.updateView(view.id, { ...view.config, [key]: p.id })}>
            {p.name}
          </button>
        ))}
        <button type="button" className="btn btn-pop" onClick={() => void make()}>
          + {kind === 'board' ? t.board.makeStatus : t.calendar.makeDate}
        </button>
      </div>
    </div>
  );
}

// Columns by a select property; drag a card to another column (or use its
// "move to" menu on a phone), "+" adds a row with that column's value.
export function BoardView({
  rows,
  view,
  onOpen,
  onNew,
}: {
  rows: Row[];
  view: View;
  onOpen: (rowId: string) => void;
  onNew: (values: Record<string, CellValue>) => void;
}) {
  const { table, ops, t } = useTable();
  const group = table.properties.find((p) => p.id === view.config.groupBy);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: string; index: number } | null>(null);
  if (!group) return <NeedProp view={view} kind="board" />;

  const columns = groupForBoard(rows, group);
  const shown = visibleProps(table.properties, view).filter((p) => p.id !== group.id);
  const valueFor = (optionId: string | null): CellValue => (optionId == null ? null : group.type === 'multi_select' ? [optionId] : optionId);

  const drop = (optionId: string | null, list: Row[]) => {
    if (!drag) return;
    const row = rows.find((r) => r.id === drag);
    if (!row) return;
    const rest = list.filter((r) => r.id !== drag);
    const index = over?.col === (optionId ?? '') ? Math.min(over.index, rest.length) : rest.length;
    const position = positionBetween(rest[index - 1]?.position, rest[index]?.position);
    const current = row.values[group.id];
    const currentId = Array.isArray(current) ? current[0] : current;
    const values = (currentId ?? null) === optionId ? undefined : { [group.id]: valueFor(optionId) };
    ops.moveRow(drag, { position, values });
    setDrag(null);
    setOver(null);
  };

  return (
    <div className="tb-board">
      {columns.map((col) => {
        const key = col.option?.id ?? '';
        return (
          <section
            key={key}
            className={`tb-col ${over?.col === key ? 'is-over' : ''}`}
            data-color={col.option?.color ?? 'none'}
            aria-label={col.option?.name ?? t.board.none}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              // Insert before the first card whose middle is below the pointer.
              const cards = [...e.currentTarget.querySelectorAll<HTMLElement>('.tb-card:not(.is-dragging)')];
              const i = cards.findIndex((c) => {
                const r = c.getBoundingClientRect();
                return e.clientY < r.top + r.height / 2;
              });
              setOver({ col: key, index: i < 0 ? cards.length : i });
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(col.option?.id ?? null, col.rows);
            }}
          >
            <header className="tb-col-head">
              {col.option ? <Tag option={col.option} /> : <span className="tb-col-none">{t.board.none}</span>}
              <span className="tb-col-count num">{col.rows.length}</span>
            </header>
            <div className="tb-col-cards">
              {col.rows.map((row, i) => (
                <div key={row.id} className={over?.col === key && over.index === i && drag !== row.id ? 'tb-drop-before' : undefined}>
                  <Card
                    row={row}
                    props={shown}
                    onOpen={() => onOpen(row.id)}
                    draggable
                    dragging={drag === row.id}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', row.id);
                      setDrag(row.id);
                    }}
                    onDragEnd={() => {
                      setDrag(null);
                      setOver(null);
                    }}
                    extraMenu={(close) => (
                      <li>
                        <p className="tb-menu-title">{t.board.moveTo}</p>
                        <ul className="tb-menu">
                          {columns
                            .filter((c) => c !== col)
                            .map((c) => (
                              <li key={c.option?.id ?? ''}>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="tb-menu-item"
                                  onClick={() => {
                                    close();
                                    ops.moveRow(row.id, { values: { [group.id]: valueFor(c.option?.id ?? null) } });
                                  }}
                                >
                                  {c.option ? <Tag option={c.option} /> : t.board.none}
                                </button>
                              </li>
                            ))}
                        </ul>
                      </li>
                    )}
                  />
                </div>
              ))}
              {over?.col === key && over.index >= col.rows.filter((r) => r.id !== drag).length && <div className="tb-drop-end" />}
            </div>
            <button type="button" className="tb-col-add" onClick={() => onNew({ [group.id]: valueFor(col.option?.id ?? null) })}>
              + {t.newRow}
            </button>
          </section>
        );
      })}
    </div>
  );
}

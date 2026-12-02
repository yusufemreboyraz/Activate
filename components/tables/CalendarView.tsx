'use client';

import { useState } from 'react';
import { monthGrid, shiftMonth, type CellValue, type Row, type View } from '@/lib/tables';
import { Card, NeedProp } from './BoardView';
import { formatDate } from './Cell';
import { visibleProps } from './GridView';
import { useTable } from './TableContext';

const SHOW = 3; // cards per day before "+n more"

// A month of days, Monday first, each row on the day of the view's date
// column. Drag a card to another day; "+" on a day adds a row dated that day.
// On a phone the month becomes a list of the days that have rows.
export function CalendarView({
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
  const { table, ops, t, f, today, locale } = useTable();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const prop = table.properties.find((p) => p.id === view.config.dateProp);
  if (!prop) return <NeedProp view={view} kind="calendar" />;

  const { weeks, undated } = monthGrid(month, rows, prop);
  const shown = visibleProps(table.properties, view).filter((p) => p.id !== prop.id);
  const title = new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));

  const card = (row: Row, dense = true) => (
    <Card
      key={row.id}
      dense={dense}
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
    />
  );

  const dropOn = (date: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!drag) return;
      e.preventDefault();
      setOver(date ?? '');
    },
    onDragLeave: () => setOver((o) => (o === (date ?? '') ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (drag && rows.find((r) => r.id === drag)?.values[prop.id] !== date) ops.moveRow(drag, { values: { [prop.id]: date } });
      setDrag(null);
      setOver(null);
    },
  });

  const agenda = weeks.flat().filter((d) => d.inMonth && (d.rows.length || d.date === today));

  return (
    <div className="tb-cal">
      <div className="tb-cal-bar">
        <h3 className="tb-cal-title">{title}</h3>
        <div className="tb-cal-nav">
          <button type="button" className="tb-icon-btn" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label={t.calendar.prev}>
            ←
          </button>
          <button type="button" className="tb-chip" onClick={() => setMonth(today.slice(0, 7))}>
            {t.calendar.today}
          </button>
          <button type="button" className="tb-icon-btn" onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label={t.calendar.next}>
            →
          </button>
        </div>
      </div>

      <div className="tb-month" role="grid" aria-label={title}>
        <div className="tb-month-head" role="row">
          {weeks[0].map((d) => (
            <span key={d.date} role="columnheader" className="tb-month-wd">
              {f.weekdayShort(d.date)}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0].date} className="tb-week" role="row">
            {week.map((d) => {
              const many = d.rows.length > SHOW && !open.has(d.date);
              return (
                <div
                  key={d.date}
                  role="gridcell"
                  className={`tb-day ${d.inMonth ? '' : 'is-out'} ${d.date === today ? 'is-today' : ''} ${over === d.date ? 'is-over' : ''}`}
                  {...dropOn(d.date)}
                >
                  <div className="tb-day-head">
                    <span className="tb-day-num num">{Number(d.date.slice(8))}</span>
                    <button type="button" className="tb-day-add" onClick={() => onNew({ [prop.id]: d.date })} aria-label={`${t.calendar.add}: ${formatDate(d.date, f, today)}`}>
                      +
                    </button>
                  </div>
                  <div className="tb-day-cards">{(many ? d.rows.slice(0, SHOW) : d.rows).map((r) => card(r))}</div>
                  {many && (
                    <button type="button" className="tb-day-more" onClick={() => setOpen((s) => new Set(s).add(d.date))}>
                      {t.calendar.more(d.rows.length - SHOW)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <ol className="tb-agenda">
        {agenda.length === 0 && <li className="tb-agenda-empty">{t.calendar.emptyMonth}</li>}
        {agenda.map((d) => (
          <li key={d.date} className={`tb-agenda-day ${d.date === today ? 'is-today' : ''}`}>
            <div className="tb-agenda-head">
              <span>
                {f.weekday(d.date)} · {formatDate(d.date, f, today)}
              </span>
              <button type="button" className="tb-day-add" onClick={() => onNew({ [prop.id]: d.date })} aria-label={t.calendar.add}>
                +
              </button>
            </div>
            <div className="tb-day-cards">{d.rows.map((r) => card(r, false))}</div>
          </li>
        ))}
      </ol>

      {undated.length > 0 && (
        <details className={`tb-undated ${over === '' ? 'is-over' : ''}`} {...dropOn(null)}>
          <summary>{t.calendar.undated(undated.length)}</summary>
          <div className="tb-undated-cards">{undated.map((r) => card(r, false))}</div>
        </details>
      )}
    </div>
  );
}

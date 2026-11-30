'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import { savePlanAction, type PlanState } from '@/app/(app)/office-hours/actions';
import { copyDay, DAY_GROUPS, DAY_MIN, formatClock, parseClock, WEEKDAYS, type DayGroup, type WeeklyBlock } from '@/lib/officeHours';
import { formatter, messages, type Locale } from '@/lib/i18n';

type Row = { key: number; from: string; to: string };
type Week = Record<number, Row[]>;

let nextKey = 1;
const row = (from: string, to: string): Row => ({ key: nextKey++, from, to });

function toWeek(blocks: WeeklyBlock[]): Week {
  const week: Week = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  for (const b of blocks) week[b.weekday]!.push(row(formatClock(b.startMin), formatClock(b.endMin === DAY_MIN ? 0 : b.endMin)));
  return week;
}

function minutes(r: Row): number {
  const a = parseClock(r.from);
  let b = parseClock(r.to);
  if (b === 0) b = DAY_MIN;
  return a != null && b != null && b > a ? b - a : 0;
}

// The weekly plan as seven rows of time ranges. The server checks everything
// again (lib/officeHours.ts validatePlan); this only keeps typing pleasant.
export function PlanEditor({
  initial,
  workspaceId,
  userId,
  dayNames,
  cancelHref,
  remind,
  locale,
}: {
  initial: WeeklyBlock[];
  remind: boolean;
  workspaceId: string;
  userId: string;
  dayNames: string[]; // Monday..Sunday
  cancelHref: string;
  locale: Locale;
}) {
  const t = messages(locale).office.editor;
  const f = formatter(locale);
  const [week, setWeek] = useState<Week>(() => toWeek(initial));
  const [state, action, pending] = useActionState<PlanState, FormData>(savePlanAction, null);

  const update = (day: number, rows: Row[]) => setWeek((w) => ({ ...w, [day]: rows }));
  const add = (day: number) => {
    const rows = week[day]!;
    const last = rows[rows.length - 1];
    const start = last ? Math.min((parseClock(last.to) || DAY_MIN) + 60, DAY_MIN - 60) : 14 * 60;
    update(day, [...rows, row(formatClock(start), formatClock(Math.min(start + 120, DAY_MIN) % DAY_MIN))]);
  };
  // The "copy to" panel: open under one day at a time.
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [targets, setTargets] = useState<number[]>([]);
  // The week before the last copy, so it can be undone.
  const [undo, setUndo] = useState<{ week: Week; day: number; count: number } | null>(null);

  const openCopy = (day: number) => {
    setCopyFrom((d) => (d === day ? null : day));
    setTargets([]);
  };
  const toggleTarget = (day: number) => setTargets((ts) => (ts.includes(day) ? ts.filter((x) => x !== day) : [...ts, day]));
  const pickGroup = (group: DayGroup) => {
    const days = DAY_GROUPS[group].filter((d) => d !== copyFrom);
    // A shortcut that is already fully picked unpicks its days.
    setTargets((ts) => (days.every((d) => ts.includes(d)) ? ts.filter((d) => !days.includes(d as never)) : [...new Set([...ts, ...days])]));
  };
  const applyCopy = () => {
    if (copyFrom == null || targets.length === 0) return;
    setUndo({ week, day: copyFrom, count: targets.length });
    setWeek(copyDay(week, copyFrom, targets, (r) => row(r.from, r.to)));
    setCopyFrom(null);
    setTargets([]);
  };

  const plan = WEEKDAYS.flatMap((d) => week[d]!.map((r) => ({ weekday: d, from: r.from, to: r.to })));
  const totalMin = WEEKDAYS.reduce((sum, d) => sum + week[d]!.reduce((s, r) => s + minutes(r), 0), 0);

  return (
    <form action={action} className="planform">
      <input type="hidden" name="w" value={workspaceId} />
      <input type="hidden" name="u" value={userId} />
      <input type="hidden" name="plan" value={JSON.stringify(plan)} />

      <div className="planform-tools">
        <span className="planform-total num">{t.total(f.durationShown(totalMin * 60_000))}</span>
        {undo && (
          <p className="planform-note" role="status">
            {t.copied(dayNames[undo.day - 1] ?? '', undo.count)}{' '}
            <button
              type="button"
              className="linkbtn"
              onClick={() => {
                setWeek(undo.week);
                setUndo(null);
              }}
            >
              {t.undo}
            </button>
          </p>
        )}
      </div>

      <ol className="plandays">
        {WEEKDAYS.map((d) => {
          const rows = week[d]!;
          const bad = state?.weekday === d;
          return (
            <li key={d} className={`planday${rows.length ? '' : ' is-off'}${bad ? ' is-bad' : ''}`}>
              <h3 className="planday-name">{dayNames[d - 1]}</h3>
              <div className="planday-rows">
                {rows.length === 0 && <span className="planday-off">{t.off}</span>}
                {rows.map((r, i) => (
                  <div key={r.key} className="planrow">
                    <label>
                      <span className="sr-only">{`${dayNames[d - 1]} ${t.from}`}</span>
                      <input
                        type="time"
                        step={900}
                        required
                        value={r.from}
                        onChange={(e) => update(d, rows.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))}
                      />
                    </label>
                    <span aria-hidden="true">–</span>
                    <label>
                      <span className="sr-only">{`${dayNames[d - 1]} ${t.to}`}</span>
                      <input
                        type="time"
                        step={900}
                        required
                        value={r.to}
                        onChange={(e) => update(d, rows.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))}
                      />
                    </label>
                    <button type="button" className="planrow-x" onClick={() => update(d, rows.filter((_, j) => j !== i))} aria-label={`${t.remove}: ${dayNames[d - 1]} ${r.from}–${r.to}`}>
                      ×
                    </button>
                  </div>
                ))}
                <button type="button" className="planday-add" onClick={() => add(d)}>{t.add}</button>
              </div>
              <button
                type="button"
                className={`planday-copy${copyFrom === d ? ' is-open' : ''}`}
                onClick={() => openCopy(d)}
                aria-expanded={copyFrom === d}
                aria-controls={copyFrom === d ? `copy-${d}` : undefined}
                aria-label={t.copyLabel(dayNames[d - 1] ?? '')}
              >
                <span aria-hidden="true">⧉</span> {t.copy}
              </button>
              {copyFrom === d && (
                <CopyPanel
                  id={`copy-${d}`}
                  from={d}
                  title={t.copyTitle(dayNames[d - 1] ?? '')}
                  dayNames={dayNames}
                  week={week}
                  targets={targets}
                  onToggle={toggleTarget}
                  onGroup={pickGroup}
                  onApply={applyCopy}
                  onClose={() => setCopyFrom(null)}
                  locale={locale}
                />
              )}
            </li>
          );
        })}
      </ol>

      <label className="planform-remind">
        <input type="checkbox" name="remind" defaultChecked={remind} />
        <span>{t.remind}</span>
      </label>

      {state?.error && (
        <p className="formerr" role="alert">
          {state.weekday ? `${dayNames[state.weekday - 1]}: ` : ''}
          {t.errors[state.error]}
        </p>
      )}
      <div className="planform-actions">
        <button type="submit" className="btn btn-pop" disabled={pending}>{pending ? t.saving : t.save}</button>
        <Link className="btn btn-ghost" href={cancelHref}>{t.cancel}</Link>
      </div>
    </form>
  );
}

// Pick the days that get a copy of one day's hours. Days are checkboxes; the
// shortcuts above them tick a whole group. Nothing changes until "apply".
function CopyPanel({
  id,
  from,
  title,
  dayNames,
  week,
  targets,
  onToggle,
  onGroup,
  onApply,
  onClose,
  locale,
}: {
  id: string;
  from: number;
  title: string;
  dayNames: string[];
  week: Week;
  targets: number[];
  onToggle: (day: number) => void;
  onGroup: (group: DayGroup) => void;
  onApply: () => void;
  onClose: () => void;
  locale: Locale;
}) {
  const t = messages(locale).office.editor;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button')?.focus();
  }, []);
  const groups = Object.keys(DAY_GROUPS) as DayGroup[];
  const summary = (day: number) => {
    const rows = week[day] ?? [];
    return rows.length ? rows.map((r) => `${r.from}–${r.to}`).join(', ') : t.copyEmpty;
  };
  return (
    <div
      ref={ref}
      id={id}
      className="copypanel"
      role="group"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <p className="copypanel-title">{title}</p>
      <div className="copypanel-groups">
        {groups.map((g) => {
          const days = DAY_GROUPS[g].filter((d) => d !== from);
          const on = days.length > 0 && days.every((d) => targets.includes(d));
          return (
            <button key={g} type="button" className={`chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => onGroup(g)}>
              {t.copyGroups[g]}
            </button>
          );
        })}
      </div>
      <div className="copypanel-days">
        {WEEKDAYS.map((d) => (
          <label key={d} className={`copypanel-day${d === from ? ' is-source' : ''}`}>
            <input type="checkbox" checked={d === from || targets.includes(d)} disabled={d === from} onChange={() => onToggle(d)} />
            <span className="copypanel-name">{dayNames[d - 1]}</span>
            <span className="copypanel-now num">{summary(d)}</span>
          </label>
        ))}
      </div>
      <div className="copypanel-actions">
        <button type="button" className="btn btn-pop" disabled={targets.length === 0} onClick={onApply}>{t.copyApply(targets.length)}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>{t.copyCancel}</button>
      </div>
    </div>
  );
}

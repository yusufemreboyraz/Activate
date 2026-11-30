'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { savePlanAction, type PlanState } from '@/app/(app)/office-hours/actions';
import { DAY_MIN, formatClock, parseClock, WEEKDAYS, type WeeklyBlock } from '@/lib/officeHours';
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
  const copyMonday = () =>
    setWeek((w) => {
      const next = { ...w };
      for (const d of [2, 3, 4, 5]) next[d] = w[1]!.map((r) => row(r.from, r.to));
      return next;
    });
  const clearWeekend = () => setWeek((w) => ({ ...w, 6: [], 7: [] }));

  const plan = WEEKDAYS.flatMap((d) => week[d]!.map((r) => ({ weekday: d, from: r.from, to: r.to })));
  const totalMin = WEEKDAYS.reduce((sum, d) => sum + week[d]!.reduce((s, r) => s + minutes(r), 0), 0);

  return (
    <form action={action} className="planform">
      <input type="hidden" name="w" value={workspaceId} />
      <input type="hidden" name="u" value={userId} />
      <input type="hidden" name="plan" value={JSON.stringify(plan)} />

      <div className="planform-tools">
        <button type="button" className="btn btn-ghost" onClick={copyMonday} disabled={week[1]!.length === 0}>{t.copyWeekdays}</button>
        <button type="button" className="btn btn-ghost" onClick={clearWeekend}>{t.clearWeekend}</button>
        <span className="planform-total num">{t.total(f.durationShown(totalMin * 60_000))}</span>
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

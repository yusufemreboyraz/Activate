import Link from 'next/link';
import { ScrollEnd } from '@/components/brand/ScrollEnd';
import type { HeatmapDay } from '@/lib/activityService';
import { formatter, messages, type Locale } from '@/lib/i18n';

const HOUR = 3_600_000;

export function heatLevel(ms: number): number {
  if (ms <= 0) return 0;
  if (ms < HOUR) return 1;
  if (ms < 3 * HOUR) return 2;
  if (ms < 6 * HOUR) return 3;
  return 4;
}

// Weekday of a YYYY-MM-DD date, Monday = 0.
function mondayIndex(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}

// The year at a glance, one square per day. Cells are links to that day but stay out of the
// tab order; the day navigation above is the keyboard path.
export function Heatmap({
  days,
  selected,
  today,
  hrefFor,
  locale,
}: {
  days: HeatmapDay[];
  selected: string;
  today: string;
  hrefFor: (date: string) => string;
  locale: Locale;
}) {
  if (days.length === 0) return null;
  const t = messages(locale).heat;
  const f = formatter(locale);
  const offset = mondayIndex(days[0]!.date);
  const weeks = Math.ceil((offset + days.length) / 7);
  const total = days.filter((d) => d.date <= today).reduce((s, d) => s + d.totalActiveMs, 0);
  const activeDays = days.filter((d) => d.totalActiveMs > 0).length;

  return (
    <div className="heat-block">
      <p className="sr-only">
        {t.summary(days[0]!.date.slice(0, 4), activeDays, f.duration(total))}
      </p>
      <ScrollEnd className="heat-wrap">
        <div className="heat" style={{ ['--weeks' as string]: weeks }} aria-hidden="true">
          {days.map((d, i) => {
            if (!d.date.endsWith('-01')) return null;
            const col = Math.floor((offset + i) / 7) + 2;
            return <span key={`m${d.date}`} className="m" style={{ gridColumn: col }}>{f.monthShort(Number(d.date.slice(5, 7)) - 1)}</span>;
          })}
          {t.weekdays.map((w, i) => (
            <span key={w} className="wd" style={{ gridRow: i * 2 + 2 }}>{w}</span>
          ))}
          {days.map((d, i) => {
            const pos = offset + i;
            const style = { gridColumn: Math.floor(pos / 7) + 2, gridRow: (pos % 7) + 2 };
            const future = d.date > today;
            const level = future ? 0 : heatLevel(d.totalActiveMs);
            const cls = `hc l${level}${d.date === selected ? ' is-sel' : ''}${future ? ' is-future' : ''}`;
            const label = `${f.dayMonth(d.date)}: ${f.duration(d.totalActiveMs)}`;
            return future ? (
              <span key={d.date} className={cls} style={style} />
            ) : (
              <Link key={d.date} href={hrefFor(d.date)} className={cls} style={style} title={label} tabIndex={-1} scroll={false} />
            );
          })}
        </div>
      </ScrollEnd>
      <div className="heat-legend" aria-hidden="true">
        <span>{t.less}</span>
        {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`hc l${l}`} />)}
        <span>{t.more}</span>
      </div>
    </div>
  );
}

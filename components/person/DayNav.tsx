import Link from 'next/link';
import { DateJump } from '@/components/person/DateJump';
import { formatter, messages, type Locale } from '@/lib/i18n';
import { addDays } from '@/lib/time';

// "Bugün" / "Dün" / the weekday, and the date under it: a day page's title.
export function dayTitle(date: string, today: string, locale: Locale): { title: string; sub: string } {
  const t = messages(locale).day;
  const f = formatter(locale);
  const yesterday = addDays(today, -1);
  const named = date === today ? t.today : date === yesterday ? t.yesterday : null;
  return { title: named ?? f.weekday(date), sub: `${named ? `${f.weekday(date)} · ` : ''}${f.dayMonthYear(date)}` };
}

// ‹ › through days, back to today, and a date picker: the controls in a day
// page's header (the team page and the person page move the same way).
// `label` shows the day between the arrows when the title is something else.
export function DaySteps({
  date,
  today,
  hrefFor,
  base,
  showDay = false,
  locale,
}: {
  date: string;
  today: string;
  hrefFor: (date: string) => string;
  base: string;
  showDay?: boolean;
  locale: Locale;
}) {
  const t = messages(locale).day;
  const f = formatter(locale);
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  const isToday = date === today;
  return (
    <nav className="daysteps" aria-label={t.pick}>
      <Link className="daynav-btn" href={hrefFor(prev)} scroll={false} aria-label={t.prev(f.dayMonth(prev))}>‹</Link>
      {showDay && (
        <span className="daysteps-day" aria-live="polite">
          {dayTitle(date, today, locale).title}
        </span>
      )}
      <Link
        className="daynav-btn"
        href={hrefFor(next)}
        scroll={false}
        aria-disabled={isToday}
        tabIndex={isToday ? -1 : undefined}
        aria-label={t.next(f.dayMonth(next))}
      >›</Link>
      {!isToday && <Link className="btn btn-ghost daysteps-today" href={hrefFor(today)} scroll={false}>{t.goToday}</Link>}
      <DateJump value={date} max={today} base={base} locale={locale} />
    </nav>
  );
}

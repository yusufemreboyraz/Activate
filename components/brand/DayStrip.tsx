import type { DaySession } from '@/lib/dashboard';
import type { BaseStatus, TimeRange } from '@/lib/officeHours';
import { hourMarks, percentIn, stripWindow } from '@/lib/stripWindow';
import { formatter, messages, type Locale } from '@/lib/i18n';

const DAY = 1440;

function minuteLabel(min: number): string {
  const m = Math.max(0, Math.min(DAY, Math.round(min)));
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function describe(sessions: DaySession[], locale: Locale): string {
  const t = messages(locale);
  if (sessions.length === 0) return t.strip.none;
  const parts = sessions.map((s) => `${minuteLabel(s.startMin)}–${s.end ? minuteLabel(s.endMin) : t.now}`);
  return t.strip.list(sessions.length, parts.join(', '));
}

const pos = (window: TimeRange, start: number, end: number, min = 0.6) => {
  const left = percentIn(window, start);
  return { left: `${left}%`, width: `${Math.max(min, percentIn(window, end) - left)}%` };
};

// "8" -> "08", and the end of the day as "24".
const hourLabel = (m: number) => String(m >= DAY ? 24 : Math.floor(m / 60)).padStart(2, '0');

// The day as two labelled lanes over an hour scale: office hours ("Plan") on
// top, coloured by how each went, and Slack activity ("Aktif") below, with a
// pink line and a "şimdi" sticker at the current time. Only the part of the day
// in `window` is drawn; every card on a page passes the same window so they
// line up (lib/stripWindow.ts). Without one, the strip fits its own data.
export function DayStrip({
  sessions,
  nowMin,
  size = 'mini',
  plan = [],
  window,
  locale,
}: {
  sessions: DaySession[];
  nowMin?: number | null;
  size?: 'mini' | 'large';
  plan?: (TimeRange & { base?: BaseStatus })[];
  window?: TimeRange;
  locale: Locale;
}) {
  const t = messages(locale);
  const w = window ?? stripWindow([...sessions, ...plan], nowMin ?? null);
  const marks = hourMarks(w);
  const now = nowMin != null && nowMin >= w.startMin && nowMin <= w.endMin ? percentIn(w, nowMin) : null;
  // Hour labels that would sit under the "şimdi" sticker give way to it.
  const nearNow = (m: number) => now != null && Math.abs(percentIn(w, m) - now) < 7;
  const anchor = (p: number) => (p <= 0.5 ? ' is-first' : p >= 99.5 ? ' is-last' : '');
  // Every cell gets its row, so the now line can lie over the tracks without
  // pushing them out of place.
  const actRow = plan.length > 0 ? 2 : 1;
  const row = (n: number) => ({ gridRow: n });

  return (
    <div className={`strip strip-${size}`} role="img" aria-label={describe(sessions, locale)}>
      {plan.length > 0 && (
        <>
          <span className="strip-tag" style={row(1)} aria-hidden="true">{t.stripLanes.plan}</span>
          <span className="strip-track is-plan" style={row(1)} aria-hidden="true">
            {plan.map((p) => (
              <span key={p.startMin} className={`strip-plan is-${p.base ?? 'upcoming'}`} style={pos(w, p.startMin, p.endMin)} />
            ))}
          </span>
        </>
      )}
      <span className="strip-tag" style={row(actRow)} aria-hidden="true">{t.stripLanes.active}</span>
      <span className="strip-track is-act" style={row(actRow)} aria-hidden="true">
        {sessions.map((s, i) => (
          <span key={i} className="strip-blk" style={pos(w, s.startMin, s.endMin)} />
        ))}
      </span>
      <span className="strip-axis" style={row(actRow + 1)} aria-hidden="true">
        {marks.map((m) =>
          nearNow(m) ? null : (
            <span key={m} className={`strip-hour num${anchor(percentIn(w, m))}`} style={{ left: `${percentIn(w, m)}%` }}>
              {hourLabel(m)}
            </span>
          )
        )}
        {now != null && (
          <span className={`strip-nowtag${anchor(now)}`} style={{ left: `${now}%` }}>
            {t.stripLanes.now}
          </span>
        )}
      </span>
      {now != null && (
        <span className="strip-nowcol" style={{ gridRow: `1 / ${actRow + 1}` }} aria-hidden="true">
          <span className="strip-nowline" style={{ left: `${now}%` }} />
        </span>
      )}
    </div>
  );
}

export function sessionSpan(s: DaySession, locale: Locale): { from: string; to: string; length: string } {
  return { from: minuteLabel(s.startMin), to: s.end ? minuteLabel(s.endMin) : messages(locale).now, length: formatter(locale).duration(s.durationMs) };
}

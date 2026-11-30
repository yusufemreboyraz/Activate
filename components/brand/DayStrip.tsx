import type { DaySession } from '@/lib/dashboard';
import type { TimeRange } from '@/lib/officeHours';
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

// A 24-hour strip of the day: framed ink blocks with a pink "now" line.
export function DayStrip({
  sessions,
  nowMin,
  size = 'mini',
  plan = [],
  locale,
}: {
  sessions: DaySession[];
  nowMin?: number | null;
  size?: 'mini' | 'large';
  // Office hours of the day: drawn behind the activity as dashed boxes, so
  // plan and reality read in one glance.
  plan?: TimeRange[];
  locale: Locale;
}) {
  const large = size === 'large';
  const h = large ? 64 : 22;

  return (
    <div className="strip" role="img" aria-label={describe(sessions, locale)}>
      <div>
        <svg className="strip-svg" viewBox={`0 0 ${DAY} ${h}`} preserveAspectRatio="none" aria-hidden="true">
          <rect className="frame" x="0" y="0" width={DAY} height={h} vectorEffect="non-scaling-stroke" />
          {[180, 360, 540, 720, 900, 1080, 1260].map((x) => (
            <line key={x} className="tick" x1={x} x2={x} y1={0} y2={h} vectorEffect="non-scaling-stroke" />
          ))}
          {plan.map((p) => (
            <rect key={`p${p.startMin}`} className="plan" x={p.startMin} y={1} width={p.endMin - p.startMin} height={h - 2} vectorEffect="non-scaling-stroke" />
          ))}
          {sessions.map((s, i) => (
            <rect key={i} className={`blk ${s.end ? '' : 'open'}`} x={s.startMin} y={large ? 6 : 3} width={Math.max(4, s.endMin - s.startMin)} height={h - (large ? 12 : 6)} />
          ))}
          {nowMin != null && <line className="nowline" x1={nowMin} x2={nowMin} y1={-4} y2={h + 4} vectorEffect="non-scaling-stroke" />}
        </svg>
        {large && (
          <div className="strip-hours" aria-hidden="true">
            {['00', '03', '06', '09', '12', '15', '18', '21', '24'].map((t) => <span key={t}>{t}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}

export function sessionSpan(s: DaySession, locale: Locale): { from: string; to: string; length: string } {
  return { from: minuteLabel(s.startMin), to: s.end ? minuteLabel(s.endMin) : messages(locale).now, length: formatter(locale).duration(s.durationMs) };
}

import { formatRange, type BlockDay, type DayOfficeHours } from '@/lib/officeHours';
import { formatter, messages, type Locale } from '@/lib/i18n';

// One sticker per office hour, then the time spent outside the plan.
// Afiş prints them as small rotated stickers; Sinyal as `14:00–18:00 [yapıldı]`.
// The word is always printed, so colour never carries the state alone.
export function OfficeChips({ office, locale, showOffPlan = true }: { office: DayOfficeHours; locale: Locale; showOffPlan?: boolean }) {
  const t = messages(locale).office;
  const f = formatter(locale);
  const off = showOffPlan && office.offPlanMs >= 60_000;
  if (office.blocks.length === 0 && !off) return null;
  return (
    <ul className="oh" aria-label={t.title}>
      {office.blocks.map((b) => (
        <li key={b.startMin} className={`oh-item is-${b.status}`}>
          <span className="oh-time num">{formatRange(b)}</span>
          <StatusWord block={b} locale={locale} />
          {b.excuse && <q className="oh-why">{b.excuse.reason}</q>}
        </li>
      ))}
      {off && <li className="oh-off num">{t.offPlan(f.duration(office.offPlanMs))}</li>}
    </ul>
  );
}

export function StatusWord({ block, locale }: { block: BlockDay; locale: Locale }) {
  const t = messages(locale).office;
  const pct = block.status === 'partial' || (block.status === 'live' && block.ratio > 0) ? ` ${t.pct(Math.round(block.ratio * 100))}` : '';
  return (
    <span className={`oh-st is-${block.status}`}>
      {t.status[block.status]}
      {pct && <span className="num">{pct}</span>}
    </span>
  );
}

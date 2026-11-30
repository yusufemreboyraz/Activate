import { formatRange, type BlockDay, type DayOfficeHours } from '@/lib/officeHours';
import { formatter, messages, type Locale } from '@/lib/i18n';

// The key the excuse dialog knows a block by: "date|startMin|endMin".
export const blockKey = (b: Pick<BlockDay, 'date' | 'startMin' | 'endMin'>) => `${b.date}|${b.startMin}|${b.endMin}`;

// One entry per office hour, then the time spent outside the plan.
// Hours still to come print as the plan (dashed, no sticker); once an hour has
// started or has an excuse it gets a sticker with the word, so colour never
// carries the state alone.
//
// With `excusable`, the hours whose key is in it become buttons that open the
// excuse dialog for that hour (components/office/ExcuseDialog.tsx).
export function OfficeChips({
  office,
  locale,
  showOffPlan = true,
  excusable,
}: {
  office: DayOfficeHours;
  locale: Locale;
  showOffPlan?: boolean;
  excusable?: ReadonlySet<string>;
}) {
  const t = messages(locale).office;
  const f = formatter(locale);
  const off = showOffPlan && office.offPlanMs >= 60_000;
  if (office.blocks.length === 0 && !off) return null;
  return (
    <ul className="oh" aria-label={t.title}>
      {office.blocks.map((b) => {
        const key = blockKey(b);
        const body = (
          <>
            <span className="oh-time num">{formatRange(b)}</span>
            {b.base === 'upcoming' ? <span className="sr-only">{t.legend.upcoming}</span> : <StatusWord block={b} locale={locale} />}
            {b.excuse && <q className="oh-why"><span className="sr-only">{t.legend.excused}: </span>{b.excuse.reason}</q>}
          </>
        );
        return (
          <li key={b.startMin} className={`oh-item is-${b.base}${b.excuse ? ' has-excuse' : ''}`}>
            {excusable?.has(key) ? (
              <button type="button" className="oh-btn" data-excuse={key} aria-haspopup="dialog" aria-label={`${formatRange(b)}, ${t.legend[b.base]}${b.excuse ? ` “${b.excuse.reason}”` : ''}: ${t.excuseForm.title}`}>
                {body}
                <span className="oh-btn-cue" aria-hidden="true">✎</span>
              </button>
            ) : (
              body
            )}
          </li>
        );
      })}
      {off && <li className="oh-off num">{t.offPlan(f.duration(office.offPlanMs))}</li>}
    </ul>
  );
}

// The word for what happened in the block. An excuse does not replace it: the
// excuse text prints beside it instead.
export function StatusWord({ block, locale }: { block: BlockDay; locale: Locale }) {
  const t = messages(locale).office;
  const status = block.base;
  const pct = status === 'partial' || (status === 'live' && block.ratio > 0) ? ` ${t.pct(Math.round(block.ratio * 100))}` : '';
  return (
    <span className={`oh-st is-${status}`}>
      {t.status[status]}
      {pct && <span className="num">{pct}</span>}
    </span>
  );
}

// A small mark per status for the team grid, read next to its legend.
export const STATUS_MARK: Record<BlockDay['status'], string> = {
  done: '✓',
  partial: '◐',
  missed: '✕',
  excused: '✉',
  live: '●',
  upcoming: '',
};

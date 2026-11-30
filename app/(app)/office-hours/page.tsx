import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { Avatar } from '@/components/brand/Avatar';
import { ExcuseDialog, type ExcuseChoice } from '@/components/office/ExcuseDialog';
import { ReconnectNotice } from '@/components/office/ReconnectNotice';
import { reconnectState } from '@/lib/reconnect';
import { blockKey, OfficeChips, STATUS_MARK } from '@/components/office/OfficeChips';
import { getExcuseChoices, getWorkspaceWeek, type PersonWeek } from '@/lib/dashboard';
import { formatRange, type BlockDay, type BlockStatus, type DayOfficeHours, type OfficeSummary } from '@/lib/officeHours';
import { canEditPerson, viewerUserId } from '@/lib/officeHoursData';
import { toneOf } from '@/lib/format';
import type { Formatter, Locale, Messages } from '@/lib/i18n';
import { getI18n } from '@/lib/locale';
import { prisma } from '@/lib/prisma';
import { addDays, dateStringInZone, isDateString, startOfWeek } from '@/lib/time';
import { getViewer, pickWorkspace } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ w?: string; wk?: string; u?: string; excuse?: string; saved?: string; sent?: string; gone?: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.office.title };
}

function summaryLine(s: OfficeSummary, t: Messages): string {
  return t.office.summary(s.done, s.over, s.excused, s.fill == null ? null : Math.round(s.fill * 100), s.planned - s.over);
}

// "14–18", "9:30–12"
function shortRange(b: BlockDay): string {
  const c = (m: number) => (m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : String(Math.floor(m / 60)));
  return `${c(b.startMin)}–${c(b.endMin)}`;
}

function dayName(date: string, today: string, t: Messages, f: Formatter): string {
  return t.office.dayName(date, today, addDays(today, 1), addDays(today, -1), f.weekday(date), f.dayMonth(date));
}

export default async function OfficeHoursPage({ searchParams }: Props) {
  const viewer = (await getViewer())!;
  const params = await searchParams;
  const { locale, t, f } = await getI18n();
  const to = t.office;
  const wsId = pickWorkspace(viewer, params.w);
  if (!wsId) redirect('/');
  const ws = viewer.workspaces.find((w) => w.id === wsId)!;

  const now = new Date();
  const today = dateStringInZone(now);
  const thisWeek = startOfWeek(today);
  const weekStart = params.wk && isDateString(params.wk) ? startOfWeek(params.wk) : thisWeek;
  const isThisWeek = weekStart === thisWeek;

  const me = await viewerUserId(viewer.email, wsId);
  const focus = params.u && params.u !== me && (await canEditPerson(viewer, params.u, wsId)) ? params.u : me;
  const canEdit = focus != null && (focus === me || (await canEditPerson(viewer, focus, wsId)));

  const [week, choices, wsRow, reconnect] = await Promise.all([
    getWorkspaceWeek(wsId, weekStart, now, viewer.email),
    focus && canEdit ? getExcuseChoices(wsId, focus, now) : Promise.resolve([]),
    prisma.workspace.findUnique({ where: { id: wsId }, select: { excuseChannelId: true } }),
    reconnectState(wsId, viewer.email),
  ]);
  const focusRow = week.people.find((p) => p.userId === focus) ?? null;
  const isMine = focus === me;

  const base = `/office-hours?w=${wsId}`;
  const keep = focus && !isMine ? `&u=${focus}` : '';
  const weekHref = (d: string) => `${base}${keep}${d === thisWeek ? '' : `&wk=${d}`}`;
  const editHref = `/office-hours/edit?w=${wsId}${focus ? `&u=${focus}` : ''}`;
  const here = `${base}${keep}${isThisWeek ? '' : `&wk=${weekStart}`}`;

  const excuseChoices: ExcuseChoice[] = choices.map((c) => ({
    key: blockKey(c),
    date: c.date,
    dayLabel: dayName(c.date, today, t, f),
    range: formatRange(c),
    status: c.base === 'upcoming' ? '' : to.status[c.base],
    current: c.excuse ? { id: c.excuse.id, reason: c.excuse.reason } : null,
  }));
  const excusable = new Set(excuseChoices.map((c) => c.key));
  const preselect = params.excuse && excusable.has(params.excuse) ? params.excuse : null;
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  return (
    <>
      <ReconnectNotice state={reconnect} workspaceId={wsId} locale={locale} />
      <nav className="daynav" aria-label={to.weekNav}>
        <Link className="daynav-btn" href={weekHref(addDays(weekStart, -7))} scroll={false} aria-label={to.prevWeek}>‹</Link>
        <div className="daynav-date" aria-live="polite">
          <b>{isThisWeek ? to.thisWeek : to.weekRange(f.dayMonth(weekStart), f.dayMonth(addDays(weekStart, 6)))}</b>
          <span>{to.weekRange(f.dayMonth(weekStart), f.dayMonthYear(addDays(weekStart, 6)))}</span>
        </div>
        <Link className="daynav-btn" href={weekHref(addDays(weekStart, 7))} scroll={false} aria-label={to.nextWeek}>›</Link>
        <span className="daynav-spacer" />
        {!isThisWeek && <Link className="btn btn-ghost" href={weekHref(thisWeek)} scroll={false}>{to.goThisWeek}</Link>}
      </nav>

      {params.saved && <p className="flash" role="status">{to.editor.saved}</p>}
      {params.sent && <p className="flash" role="status">{to.excuseForm.sent}</p>}
      {params.gone && <p className="flash" role="status">{to.deleted}</p>}

      {focusRow && (
        <section className="block ohme" aria-labelledby="ohme-title">
          <div className="block-head">
            <h2 id="ohme-title">{isMine ? to.mine : to.theirs(focusRow.name)}</h2>
            {focusRow.hasPlan && <p className="num">{summaryLine(focusRow.summary, t)}</p>}
          </div>
          {!focusRow.hasPlan ? (
            <div className="empty">
              <p>{isMine ? to.noPlanMine : to.noPlanOther}</p>
              {canEdit && <div className="empty-actions"><Link className="btn btn-pop" href={editHref}>{isMine ? to.edit : to.editOther}</Link></div>}
            </div>
          ) : (
            <>
              <ol className="ohdays">
                {focusRow.days.map(({ date, office }) => (
                  <li key={date} className={`ohday${date === today ? ' is-today' : ''}`}>
                    <Link className="ohday-name" href={`/users/${focusRow.userId}?w=${wsId}${date === today ? '' : `&d=${date}`}`}>
                      {dayName(date, today, t, f)}
                    </Link>
                    {office.blocks.length === 0 && office.offPlanMs < 60_000 ? (
                      <span className="muted">{to.emptyDay}</span>
                    ) : (
                      <div className="ohday-body">
                        <OfficeChips office={office} locale={locale} excusable={canEdit ? excusable : undefined} />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {canEdit && (
                <div className="ohme-actions">
                  <button type="button" className="btn btn-pop" data-excuse="" aria-haspopup="dialog">{to.excuse}</button>
                  <Link className="btn btn-ghost" href={editHref}>{isMine ? to.edit : to.editOther}</Link>
                  {excusable.size > 0 && <p className="ohme-hint">{to.tapToExcuse}</p>}
                </div>
              )}
              {canEdit && focus && (
                <ExcuseDialog
                  key={params.sent ?? params.gone ?? 'open'}
                  choices={excuseChoices}
                  today={today}
                  workspaceId={wsId}
                  userId={focus}
                  personName={isMine ? null : focusRow.name}
                  hasChannel={Boolean(wsRow?.excuseChannelId)}
                  backHref={here}
                  openKey={preselect}
                  locale={locale}
                />
              )}
            </>
          )}
        </section>
      )}

      <section className="block" aria-labelledby="ohteam-title">
        <div className="block-head">
          <h2 id="ohteam-title">{to.team}</h2>
          <p>{to.teamDesc}</p>
        </div>
        <ul className="ohlegend" aria-label={to.legendLabel}>
          {LEGEND.map((s) => (
            <li key={s}>
              <span className={`ohm is-${s}`} aria-hidden="true"><span className="ohm-m">{STATUS_MARK[s] || '\u00a0'}</span></span>
              {to.legend[s]}
            </li>
          ))}
        </ul>
        <div className="ohgrid" role="table" aria-label={`${to.team} · ${ws.name}`}>
          <div className="ohgrid-row ohgrid-head" role="row">
            <span role="columnheader" className="ohgrid-name"><span className="sr-only">{to.team}</span></span>
            {days.map((d) => (
              <span key={d} role="columnheader" className={`ohgrid-day${d === today ? ' is-today' : ''}`}>
                <b>{f.weekdayShort(d)}</b> <span className="num">{Number(d.slice(8))}</span>
              </span>
            ))}
            <span role="columnheader" className="ohgrid-sum" title={to.sumTitle}>{to.sumHead}</span>
          </div>
          {week.people.map((p, i) => (
            <TeamRow key={p.userId} p={p} i={i} today={today} wsId={wsId} canEdit={viewer.isAdmin || p.isYou} t={t} f={f} locale={locale} />
          ))}
        </div>
      </section>

      <details className="how">
        <summary>{to.howTitle}</summary>
        <p>{to.how}</p>
      </details>
    </>
  );
}

const LEGEND: BlockStatus[] = ['done', 'partial', 'missed', 'excused', 'live', 'upcoming'];

function TeamRow({
  p,
  i,
  today,
  wsId,
  canEdit,
  t,
  f,
  locale,
}: {
  p: PersonWeek;
  i: number;
  today: string;
  wsId: string;
  canEdit: boolean;
  t: Messages;
  f: Formatter;
  locale: Locale;
}) {
  const to = t.office;
  return (
    <div role="row" className={`ohgrid-row tone-${toneOf(p.userId)}${p.hasPlan ? '' : ' is-noplan'}`} style={{ ['--i' as string]: i }}>
      <span role="rowheader" className="ohgrid-name">
        <Avatar name={p.name} src={p.image} />
        <Link className="keep-case" href={`/users/${p.userId}?w=${wsId}`}>{p.name}</Link>
        {p.isYou && <span className="you">{to.youDot}</span>}
        {canEdit && !p.isYou && (
          <Link className="ohgrid-edit" href={`/office-hours?w=${wsId}&u=${p.userId}`} aria-label={`${to.editOther}: ${p.name}`}>✎</Link>
        )}
      </span>
      {p.days.map(({ date, office }) => {
        const id = `ohpop-${p.userId}-${date}`;
        const label = dayName(date, today, t, f);
        return (
          <span key={date} role="cell" className={`ohgrid-cell${date === today ? ' is-today' : ''}`}>
            <button type="button" className="ohgrid-open" popoverTarget={id} aria-label={`${p.name}, ${label}`}>
              {office.blocks.map((b) => (
                <span key={b.startMin} className={`ohm is-${b.status}`}>
                  <span className="ohm-t num">{shortRange(b)}</span>
                  {STATUS_MARK[b.status] && <span className="ohm-m" aria-hidden="true">{STATUS_MARK[b.status]}</span>}
                  <span className="sr-only">
                    {formatRange(b)} {to.legend[b.status]}
                  </span>
                </span>
              ))}
            </button>
            <DayPopover id={id} name={p.name} label={label} office={office} href={`/users/${p.userId}?w=${wsId}${date === today ? '' : `&d=${date}`}`} t={t} locale={locale} />
          </span>
        );
      })}
      <span role="cell" className="ohgrid-sum num">
        {!p.hasPlan ? to.noPlanRow : p.summary.over ? `${p.summary.done}/${p.summary.over}` : '—'}
      </span>
    </div>
  );
}

// One person's day, opened from the team grid: every hour in full with its
// status word and excuse, and a link to the whole day.
function DayPopover({ id, name, label, office, href, t, locale }: { id: string; name: string; label: string; office: DayOfficeHours; href: string; t: Messages; locale: Locale }) {
  const to = t.office;
  return (
    <div id={id} popover="auto" className="ohpop" role="dialog" aria-label={`${name}, ${label}`}>
      <div className="ohpop-head">
        <p className="ohpop-who">
          <b className="keep-case">{name}</b>
          <span>{label}</span>
        </p>
        <button type="button" className="xdialog-x" popoverTarget={id} popoverTargetAction="hide" aria-label={to.close}>×</button>
      </div>
      {office.blocks.length === 0 && office.offPlanMs < 60_000 ? (
        <p className="muted">{to.noHoursDay}</p>
      ) : (
        <OfficeChips office={office} locale={locale} />
      )}
      <Link className="ohpop-link" href={href}>
        {to.openDay} <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Avatar } from '@/components/brand/Avatar';
import { DayStrip, sessionSpan } from '@/components/brand/DayStrip';
import { Heatmap } from '@/components/brand/Heatmap';
import { Presence } from '@/components/brand/Presence';
import { WeekBars } from '@/components/brand/WeekBars';
import { DaySteps } from '@/components/person/DayNav';
import { PageHeader } from '@/components/shell/PageHeader';
import { ExcuseDelete } from '@/components/office/ExcuseDelete';
import { OfficeChips } from '@/components/office/OfficeChips';
import { formatRange, WEEKDAYS } from '@/lib/officeHours';
import { canEditPerson } from '@/lib/officeHoursData';
import { canAccessWorkspace } from '@/lib/access';
import { getPersonDay } from '@/lib/dashboard';
import { toneOf } from '@/lib/format';
import { getI18n } from '@/lib/locale';
import { prisma } from '@/lib/prisma';
import { addDays, dateStringInZone, isDateString, startOfWeek } from '@/lib/time';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ userId: string }>; searchParams: Promise<{ d?: string; w?: string }> };

async function load(userId: string) {
  const viewer = await getViewer();
  if (!viewer) return null;
  const status = await prisma.userStatus.findUnique({ where: { userId }, select: { workspaceId: true, name: true, realName: true } });
  if (!status || !(await canAccessWorkspace(viewer.email, status.workspaceId))) return null;
  return { viewer, status };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load((await params).userId);
  const { t } = await getI18n();
  return { title: found ? found.status.realName || found.status.name : t.meta.notFound };
}

export default async function PersonPage({ params, searchParams }: Props) {
  const { userId } = await params;
  const { d } = await searchParams;
  const found = await load(userId);
  if (!found) notFound();
  const { locale, t, f } = await getI18n();
  const tp = t.person;

  const wsId = found.status.workspaceId;
  const ws = found.viewer.workspaces.find((w) => w.id === wsId);
  const now = new Date();
  const today = dateStringInZone(now);
  const date = d && isDateString(d) && d <= today ? d : today;
  const [day, canEdit] = await Promise.all([getPersonDay(userId, wsId, date, now), canEditPerson(found.viewer, userId, wsId)]);
  if (!day) notFound();
  const to = t.office;
  const office = day.office;
  const hasOffice = office.plan.length > 0 || office.recent.length > 0;
  const officeHref = `/office-hours?w=${wsId}&u=${userId}`;
  const monday = startOfWeek(today);

  const base = `/users/${userId}?w=${wsId}`;
  const hrefFor = (x: string) => (x === today ? base : `${base}&d=${x}`);
  const p = day.person;

  const nowLine =
    p.presence === 'active'
      ? p.activeSince ? t.state.activeFor(now.getTime() - p.activeSince.getTime()) : t.state.activeNow
      : p.lastSeen ? t.state.lastActive(`${dateStringInZone(p.lastSeen) === today ? '' : `${f.dayMonth(dateStringInZone(p.lastSeen))} `}${f.clock(p.lastSeen)}`) : t.state.notSeen;

  const firstLabel = day.sessions[0] ? sessionSpan(day.sessions[0], locale).from : '–';
  const lastLabel = day.sessions.length === 0 ? '–' : day.lastEnd ? sessionSpan(day.sessions[day.sessions.length - 1]!, locale).to : t.now;

  return (
    <>
      <div className={`phead-wrap tone-${toneOf(userId)} is-${p.presence}`} style={{ ['--tile' as string]: `var(--tone-${toneOf(userId)})` }}>
        <PageHeader
          kicker={ws && <span className="keep-case">{ws.name}</span>}
          lead={<Avatar name={p.name} src={p.image} />}
          title={p.name}
          keepCase
          sub={
            <>
              <Presence value={p.presence} locale={locale} />
              <span>{nowLine}</span>
            </>
          }
          actions={<DaySteps date={date} today={today} hrefFor={hrefFor} base={base} showDay locale={locale} />}
        />
      </div>

      <dl className="stats">
        <div className="stat is-main"><dt>{tp.total}</dt><dd className={`num${day.totalMs ? '' : ' zero'}`}>{f.durationShown(day.totalMs)}</dd></div>
        <div className="stat"><dt>{tp.sessions}</dt><dd className={`num${day.sessions.length ? '' : ' zero'}`}>{day.sessions.length || '—'}</dd></div>
        <div className="stat"><dt>{tp.longest}</dt><dd className={`num${day.longestMs ? '' : ' zero'}`}>{f.durationShown(day.longestMs)}</dd></div>
        <div className="stat"><dt>{tp.first}</dt><dd className="num">{firstLabel}</dd></div>
        <div className="stat"><dt>{tp.last}</dt><dd className="num">{lastLabel}</dd></div>
      </dl>

      <section className="block timeline" aria-labelledby="day-title">
        <div className="block-head">
          <h2 id="day-title">{tp.dayTitle}</h2>
          <p>{tp.dayDesc}</p>
        </div>
        <DayStrip sessions={day.sessions} nowMin={day.nowMin} size="large" plan={office.day.blocks} locale={locale} />
        <OfficeChips office={office.day} locale={locale} />
      </section>

      <div className="two">
        <section className="block" aria-labelledby="sessions-title">
          <div className="block-head">
            <h2 id="sessions-title">{tp.sessionsTitle}</h2>
            <p>{day.sessions.length ? t.state.sessions(day.sessions.length) : tp.noSessions}</p>
          </div>
          {day.sessions.length === 0 ? (
            <p className="note">{day.isToday ? tp.noneToday : tp.noneThatDay}</p>
          ) : (
            <ol className="sessions">
              {day.sessions.map((s, i) => {
                const span = sessionSpan(s, locale);
                return (
                  <li key={i} style={{ ['--i' as string]: i }}>
                    <span className="span num">{span.from}<span className="arrow" aria-label={tp.to}>→</span>{span.to}</span>
                    <span className="len">
                      <span className="sticker">{span.length}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="block" aria-labelledby="week-title">
          <div className="block-head">
            <h2 id="week-title">{tp.weekTitle}</h2>
            <p>
              {tp.weekTotal(f.duration(day.weekTotalMs))}
              {office.weekPlannedMs.some((x) => x > 0) && <span> · {to.weekLegend}</span>}
            </p>
          </div>
          <WeekBars week={day.week} selected={date} today={today} hrefFor={hrefFor} planned={office.weekPlannedMs} locale={locale} />
        </section>
      </div>

      <section className="block" aria-labelledby="office-title">
        <div className="block-head">
          <h2 id="office-title">{to.personTitle}</h2>
          {office.week.planned > 0 && (
            <p className="num">{to.summary(office.week.done, office.week.over, office.week.excused, office.week.fill == null ? null : Math.round(office.week.fill * 100), office.week.planned - office.week.over)}</p>
          )}
        </div>
        {!hasOffice ? (
          <div className="empty">
            <p>{to.noPlanOther}</p>
            {canEdit && <div className="empty-actions"><Link className="btn btn-pop" href={`/office-hours/edit?w=${wsId}&u=${userId}`}>{to.editOther}</Link></div>}
          </div>
        ) : (
          <div className="two">
            <div className="ohplan">
              <h3 className="h3">{to.planTitle}</h3>
              <dl>
                {WEEKDAYS.map((wd) => {
                  const blocks = office.plan.filter((b) => b.weekday === wd);
                  return (
                    <div key={wd} className={blocks.length ? '' : 'is-off'}>
                      <dt>{f.weekday(addDays(monday, wd - 1))}</dt>
                      <dd className="num">{blocks.length ? blocks.map(formatRange).join(', ') : '—'}</dd>
                    </div>
                  );
                })}
              </dl>
              {canEdit && (
                <div className="empty-actions">
                  <Link className="btn btn-ghost" href={`/office-hours/edit?w=${wsId}&u=${userId}`}>{to.editOther}</Link>
                  <Link className="btn btn-ghost" href={`${officeHref}#excuse`}>{to.excuse}</Link>
                </div>
              )}
            </div>
            <div className="ohrecent">
              <h3 className="h3">{to.recentTitle}</h3>
              {office.recent.length === 0 ? (
                <p className="muted">{to.recentNone}</p>
              ) : (
                <ol className="ohdays">
                  {office.recent.map((r) => (
                    <li key={r.date} className={`ohday${r.date === date ? ' is-sel' : ''}`}>
                      <Link className="ohday-name" href={hrefFor(r.date)} scroll={false}>
                        {to.dayName(r.date, today, addDays(today, 1), addDays(today, -1), f.weekday(r.date), f.dayMonth(r.date))}
                      </Link>
                      <div className="ohday-body">
                        <OfficeChips office={r.office} locale={locale} />
                        {canEdit &&
                          r.office.blocks
                            .filter((b) => b.excuse)
                            .map((b) => (
                              <ExcuseDelete key={b.excuse!.id} id={b.excuse!.id} next={hrefFor(date)} label={`${to.excuseForm.delete}: ${formatRange(b)}`} locale={locale} />
                            ))}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="block" aria-labelledby="year-title">
        <div className="block-head">
          <h2 id="year-title">{date.slice(0, 4)}</h2>
          <p>{tp.yearDesc}</p>
        </div>
        <Heatmap days={day.year} selected={date} today={today} hrefFor={hrefFor} locale={locale} />
      </section>
    </>
  );
}

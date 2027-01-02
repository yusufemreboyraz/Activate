import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { PlanEditor } from '@/components/office/PlanEditor';
import { PageHeader } from '@/components/shell/PageHeader';
import { weeklyPlanOn } from '@/lib/officeHours';
import { canEditPerson, getRemind, loadPlans, viewerUserId } from '@/lib/officeHoursData';
import { getI18n } from '@/lib/locale';
import { prisma } from '@/lib/prisma';
import { addDays, dateStringInZone, startOfWeek } from '@/lib/time';
import { getViewer, openWorkspace } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ w?: string; u?: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.office.editor.title };
}

export default async function EditOfficeHoursPage({ searchParams }: Props) {
  const viewer = (await getViewer())!;
  const params = await searchParams;
  const { locale, t, f } = await getI18n();
  const te = t.office.editor;
  const wsId = await openWorkspace(viewer, '/office-hours/edit', params);
  if (!wsId) redirect('/');

  const me = await viewerUserId(viewer.email, wsId);
  const userId = params.u ?? me;
  if (!userId || !(await canEditPerson(viewer, userId, wsId))) notFound();

  const today = dateStringInZone(new Date());
  const [plans, person, remind] = await Promise.all([
    loadPlans(wsId, today, today, userId),
    prisma.userStatus.findUnique({ where: { userId }, select: { name: true, realName: true } }),
    getRemind(userId),
  ]);
  const initial = weeklyPlanOn(plans.get(userId) ?? [], today);
  const monday = startOfWeek(today);
  const dayNames = Array.from({ length: 7 }, (_, i) => f.weekday(addDays(monday, i)));
  const isMine = userId === me;
  const backHref = `/office-hours?w=${wsId}${isMine ? '' : `&u=${userId}`}`;
  const name = person?.realName || person?.name || '';

  return (
    <>
      <PageHeader
        kicker={<Link href={backHref}>{t.office.title}</Link>}
        title={isMine ? te.title : te.titleOther(name)}
        titleId="edit-title"
      />
      <section className="block" aria-labelledby="edit-title">
        <p className="lede">{te.desc}</p>
        <PlanEditor initial={initial} workspaceId={wsId} userId={userId} dayNames={dayNames} cancelHref={backHref} remind={remind} locale={locale} />
      </section>
    </>
  );
}

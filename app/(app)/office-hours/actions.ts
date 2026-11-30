'use server';

import { redirect } from 'next/navigation';
import { DAY_MIN, parseClock, type PlanError, type WeeklyBlock } from '@/lib/officeHours';
import { canEditPerson, createExcuses, deleteExcuse, findExcuse, savePlan, setRemind, type ExcuseError, type ExcuseTarget } from '@/lib/officeHoursData';
import { announceExcuse, later, refreshAnnouncement } from '@/lib/slackOfficeHours';
import { dateStringInZone } from '@/lib/time';
import { getViewer, type Viewer } from '@/lib/viewer';

export type PlanState = { error: PlanError | 'forbidden'; weekday?: number } | null;
export type ExcuseState = { error: ExcuseError | 'forbidden' } | null;

// The viewer, if they may change office hours of `userId` in workspace `w`.
async function editor(w: string, userId: string): Promise<Viewer | null> {
  const viewer = await getViewer();
  if (!viewer || !viewer.workspaces.some((x) => x.id === w)) return null;
  return (await canEditPerson(viewer, userId, w)) ? viewer : null;
}

const back = (w: string, u: string, extra: string) => `/office-hours?w=${encodeURIComponent(w)}&u=${encodeURIComponent(u)}&${extra}`;

// The editor posts the plan as JSON: [{ weekday, from: "14:00", to: "18:00" }].
function readPlan(raw: string): WeeklyBlock[] | null {
  try {
    const rows = JSON.parse(raw) as unknown;
    if (!Array.isArray(rows) || rows.length > 7 * 12) return null;
    const out: WeeklyBlock[] = [];
    for (const row of rows) {
      const r = row as { weekday?: unknown; from?: unknown; to?: unknown };
      const startMin = typeof r.from === 'string' ? parseClock(r.from) : null;
      // "00:00" as an end means midnight at the end of the day.
      let endMin = typeof r.to === 'string' ? parseClock(r.to) : null;
      if (endMin === 0) endMin = DAY_MIN;
      if (typeof r.weekday !== 'number' || startMin == null || endMin == null) return null;
      out.push({ weekday: r.weekday, startMin, endMin });
    }
    return out;
  } catch {
    return null;
  }
}

export async function savePlanAction(_prev: PlanState, form: FormData): Promise<PlanState> {
  const w = String(form.get('w') ?? '');
  const u = String(form.get('u') ?? '');
  if (!(await editor(w, u))) return { error: 'forbidden' };
  const blocks = readPlan(String(form.get('plan') ?? '[]'));
  if (!blocks) return { error: 'range' };
  const result = await savePlan({ workspaceId: w, userId: u, blocks, today: dateStringInZone(new Date()) });
  if (!result.ok) return { error: result.error, weekday: result.weekday };
  await setRemind(u, form.get('remind') === 'on');
  redirect(back(w, u, 'saved=1'));
}

export async function createExcuseAction(_prev: ExcuseState, form: FormData): Promise<ExcuseState> {
  const w = String(form.get('w') ?? '');
  const u = String(form.get('u') ?? '');
  const viewer = await editor(w, u);
  if (!viewer) return { error: 'forbidden' };
  const targets: ExcuseTarget[] = [];
  for (const value of form.getAll('block')) {
    const [date, start, end] = String(value).split('|');
    const startMin = Number(start);
    const endMin = Number(end);
    if (!date || !Number.isInteger(startMin) || !Number.isInteger(endMin)) return { error: 'block' };
    targets.push({ date, startMin, endMin });
  }
  const result = await createExcuses({
    workspaceId: w,
    userId: u,
    targets,
    reason: String(form.get('reason') ?? ''),
    createdBy: viewer.email,
    today: dateStringInZone(new Date()),
  });
  if (!result.ok) return { error: result.error };
  if (form.get('notify') === 'on') later(() => announceExcuse(result.groupId));
  redirect(back(w, u, `sent=${Date.now()}`));
}

// The person, whoever wrote it, or an admin may delete an excuse.
export async function deleteExcuseAction(form: FormData): Promise<void> {
  const id = String(form.get('id') ?? '');
  const next = String(form.get('next') ?? '/office-hours');
  const excuse = await findExcuse(id);
  const viewer = await getViewer();
  if (!excuse || !viewer || !viewer.workspaces.some((x) => x.id === excuse.workspaceId)) return;
  const allowed = excuse.createdBy === viewer.email || (await canEditPerson(viewer, excuse.userId, excuse.workspaceId));
  if (!allowed) return;
  await deleteExcuse(id);
  later(() => refreshAnnouncement(excuse));
  redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/office-hours');
}

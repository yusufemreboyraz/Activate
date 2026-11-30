// Office hours in the database: plans and excuses. Server-only (Prisma).
// The rules (what counts as done, what a valid plan is) live in lib/officeHours.ts.
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { addDays } from '@/lib/time';
import {
  MAX_REASON,
  excuseWindow,
  planForDate,
  validatePlan,
  type ExcuseView,
  type PlanBlock,
  type PlanError,
  type TimeRange,
  type WeeklyBlock,
} from '@/lib/officeHours';

const group = <T extends { userId: string }>(rows: T[]) => {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const list = out.get(row.userId) ?? [];
    list.push(row);
    out.set(row.userId, list);
  }
  return out;
};

// Every plan row that is in force on at least one day of [from, to].
export async function loadPlans(workspaceId: string, from: string, to: string, userId?: string): Promise<Map<string, PlanBlock[]>> {
  const rows = await prisma.officeHourBlock.findMany({
    where: {
      workspaceId,
      ...(userId ? { userId } : {}),
      validFrom: { lte: to },
      OR: [{ validTo: null }, { validTo: { gte: from } }],
    },
    select: { userId: true, weekday: true, startMin: true, endMin: true, validFrom: true, validTo: true },
  });
  return group(rows);
}

export async function loadExcuses(workspaceId: string, from: string, to: string, userId?: string): Promise<Map<string, ExcuseView[]>> {
  const rows = await prisma.officeHourExcuse.findMany({
    where: { workspaceId, ...(userId ? { userId } : {}), date: { gte: from, lte: to } },
    select: { id: true, groupId: true, userId: true, date: true, startMin: true, endMin: true, reason: true, createdBy: true },
    orderBy: { createdAt: 'asc' },
  });
  return group(rows);
}

// Replaces a person's weekly plan from `today` on. Days before today keep the
// plan they had: rows already in force are closed yesterday, rows that only
// started today (an earlier save the same day) are dropped.
export async function savePlan(input: {
  workspaceId: string;
  userId: string;
  blocks: WeeklyBlock[];
  today: string;
}): Promise<{ ok: true } | { ok: false; error: PlanError; weekday: number }> {
  const checked = validatePlan(input.blocks);
  if (!checked.ok) return checked;
  const { workspaceId, userId, today } = input;
  const yesterday = addDays(today, -1);

  await prisma.$transaction([
    prisma.officeHourBlock.deleteMany({ where: { workspaceId, userId, validFrom: { gte: today } } }),
    prisma.officeHourBlock.updateMany({
      where: { workspaceId, userId, validFrom: { lt: today }, OR: [{ validTo: null }, { validTo: { gte: today } }] },
      data: { validTo: yesterday },
    }),
    prisma.officeHourBlock.createMany({
      data: checked.blocks.map((b) => ({ workspaceId, userId, weekday: b.weekday, startMin: b.startMin, endMin: b.endMin, validFrom: today })),
    }),
  ]);
  return { ok: true };
}

export type ExcuseError = 'reason' | 'empty' | 'block';

export interface ExcuseTarget extends TimeRange {
  date: string;
}

// Writes one reason for one or more planned blocks. Each target must be a block
// of the person's plan on that date, inside the excuse window. A block that
// already had an excuse gets the new one instead.
export async function createExcuses(input: {
  workspaceId: string;
  userId: string;
  targets: ExcuseTarget[];
  reason: string;
  createdBy: string;
  today: string;
}): Promise<{ ok: true; groupId: string; targets: ExcuseTarget[] } | { ok: false; error: ExcuseError }> {
  const reason = input.reason.trim().replace(/\s+/g, ' ');
  if (!reason || reason.length > MAX_REASON) return { ok: false, error: 'reason' };
  if (input.targets.length === 0) return { ok: false, error: 'empty' };

  const window = excuseWindow(input.today);
  const from = window[0]!;
  const to = window[window.length - 1]!;
  const plan = (await loadPlans(input.workspaceId, from, to, input.userId)).get(input.userId) ?? [];

  const seen = new Set<string>();
  const targets: ExcuseTarget[] = [];
  for (const t of input.targets) {
    if (!window.includes(t.date)) return { ok: false, error: 'block' };
    const planned = planForDate(plan, t.date).some((b) => b.startMin === t.startMin && b.endMin === t.endMin);
    if (!planned) return { ok: false, error: 'block' };
    const key = `${t.date}/${t.startMin}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({ date: t.date, startMin: t.startMin, endMin: t.endMin });
  }

  const groupId = randomUUID();
  await prisma.$transaction([
    ...targets.map((t) =>
      prisma.officeHourExcuse.deleteMany({
        where: { workspaceId: input.workspaceId, userId: input.userId, date: t.date, startMin: { lt: t.endMin }, endMin: { gt: t.startMin } },
      })
    ),
    prisma.officeHourExcuse.createMany({
      data: targets.map((t) => ({
        groupId,
        workspaceId: input.workspaceId,
        userId: input.userId,
        date: t.date,
        startMin: t.startMin,
        endMin: t.endMin,
        reason,
        createdBy: input.createdBy.toLowerCase(),
      })),
    }),
  ]);
  return { ok: true, groupId, targets };
}

export async function getRemind(userId: string): Promise<boolean> {
  const row = await prisma.officeHourPrefs.findUnique({ where: { userId } });
  return row?.remind ?? true;
}

export async function setRemind(userId: string, remind: boolean): Promise<void> {
  await prisma.officeHourPrefs.upsert({ where: { userId }, create: { userId, remind }, update: { remind } });
}

export async function findExcuse(id: string) {
  return prisma.officeHourExcuse.findUnique({ where: { id } });
}

export async function deleteExcuse(id: string) {
  await prisma.officeHourExcuse.deleteMany({ where: { id } });
}

// May the viewer change this person's office hours and excuses? The person
// themself (their Slack email) or an app admin, and only inside a workspace the
// viewer can see (the caller checks that).
export async function canEditPerson(viewer: { email: string; isAdmin: boolean }, userId: string, workspaceId: string): Promise<boolean> {
  const status = await prisma.userStatus.findUnique({ where: { userId }, select: { workspaceId: true, email: true, isMember: true } });
  if (!status || status.workspaceId !== workspaceId || !status.isMember) return false;
  return viewer.isAdmin || status.email === viewer.email.toLowerCase();
}

// The viewer's own Slack user id in a workspace, if they are a member there.
export async function viewerUserId(email: string, workspaceId: string): Promise<string | null> {
  const row = await prisma.userStatus.findFirst({
    where: { workspaceId, email: email.toLowerCase(), isMember: true },
    select: { userId: true },
  });
  return row?.userId ?? null;
}

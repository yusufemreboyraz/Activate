import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '@/test/db';
import { canEditPerson, createExcuses, loadExcuses, loadPlans, savePlan } from './officeHoursData';
import { getExcuseChoices, getWorkspaceDay } from './dashboard';
import { planForDate } from './officeHours';

const WS = 'T_TEST';
const h = (hh: number) => hh * 60;

beforeEach(async () => {
  await resetDatabase();
  await prisma.workspace.create({ data: { id: WS, name: 'Test', botToken: 'enc:v1:x:y:z' } });
  await prisma.userStatus.createMany({
    data: [
      { userId: 'U1', workspaceId: WS, name: 'Maya', email: 'maya@example.com', updatedAt: new Date() },
      { userId: 'U2', workspaceId: WS, name: 'Leo', email: 'leo@example.com', updatedAt: new Date() },
    ],
  });
});

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe('savePlan', () => {
  it('keeps the old plan for past days and the new one from today', async () => {
    await savePlan({ workspaceId: WS, userId: 'U1', today: '2026-11-16', blocks: [{ weekday: 1, startMin: h(10), endMin: h(12) }] });
    await savePlan({ workspaceId: WS, userId: 'U1', today: '2026-11-30', blocks: [{ weekday: 1, startMin: h(14), endMin: h(18) }] });
    const plan = (await loadPlans(WS, '2026-11-01', '2026-12-31')).get('U1')!;
    expect(planForDate(plan, '2026-11-23')).toEqual([{ startMin: h(10), endMin: h(12) }]);
    expect(planForDate(plan, '2026-11-30')).toEqual([{ startMin: h(14), endMin: h(18) }]);
  });

  it('replaces a plan saved earlier the same day', async () => {
    await savePlan({ workspaceId: WS, userId: 'U1', today: '2026-11-30', blocks: [{ weekday: 1, startMin: h(10), endMin: h(12) }] });
    await savePlan({ workspaceId: WS, userId: 'U1', today: '2026-11-30', blocks: [{ weekday: 2, startMin: h(10), endMin: h(12) }] });
    expect(await prisma.officeHourBlock.count()).toBe(1);
  });

  it('refuses overlapping blocks and writes nothing', async () => {
    const r = await savePlan({
      workspaceId: WS,
      userId: 'U1',
      today: '2026-11-30',
      blocks: [{ weekday: 1, startMin: h(10), endMin: h(12) }, { weekday: 1, startMin: h(11), endMin: h(13) }],
    });
    expect(r).toMatchObject({ ok: false, error: 'overlap' });
    expect(await prisma.officeHourBlock.count()).toBe(0);
  });
});

describe('createExcuses', () => {
  beforeEach(async () => {
    // Mondays and Tuesdays 14-18.
    await savePlan({
      workspaceId: WS,
      userId: 'U1',
      today: '2026-11-01',
      blocks: [{ weekday: 1, startMin: h(14), endMin: h(18) }, { weekday: 2, startMin: h(14), endMin: h(18) }],
    });
  });

  it('writes one reason for several blocks', async () => {
    const r = await createExcuses({
      workspaceId: WS,
      userId: 'U1',
      today: '2026-11-30',
      reason: '  sınav  haftası ',
      createdBy: 'Maya@example.com',
      targets: [
        { date: '2026-11-30', startMin: h(14), endMin: h(18) },
        { date: '2026-12-01', startMin: h(14), endMin: h(18) },
      ],
    });
    expect(r.ok).toBe(true);
    const rows = (await loadExcuses(WS, '2026-11-30', '2026-12-01')).get('U1')!;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.reason).toBe('sınav haftası');
    expect(rows[0]!.groupId).toBe(rows[1]!.groupId);
    expect(rows[0]!.createdBy).toBe('maya@example.com');
  });

  it('refuses a block that is not in the plan or outside the window', async () => {
    const base = { workspaceId: WS, userId: 'U1', today: '2026-11-30', reason: 'x', createdBy: 'maya@example.com' };
    expect(await createExcuses({ ...base, targets: [{ date: '2026-11-30', startMin: h(9), endMin: h(10) }] })).toMatchObject({ ok: false, error: 'block' });
    expect(await createExcuses({ ...base, targets: [{ date: '2026-12-14', startMin: h(14), endMin: h(18) }] })).toMatchObject({ ok: false, error: 'block' });
    expect(await createExcuses({ ...base, reason: '   ', targets: [{ date: '2026-11-30', startMin: h(14), endMin: h(18) }] })).toMatchObject({ ok: false, error: 'reason' });
  });

  it('replaces an earlier excuse for the same block', async () => {
    const base = { workspaceId: WS, userId: 'U1', today: '2026-11-30', createdBy: 'maya@example.com', targets: [{ date: '2026-11-30', startMin: h(14), endMin: h(18) }] };
    await createExcuses({ ...base, reason: 'ilk' });
    await createExcuses({ ...base, reason: 'ikinci' });
    const rows = (await loadExcuses(WS, '2026-11-30', '2026-11-30')).get('U1')!;
    expect(rows.map((r) => r.reason)).toEqual(['ikinci']);
  });

  it('shows on the team day and leaves done blocks out of the picker', async () => {
    // Monday 30 Nov, 19:00 Istanbul (16:00 UTC): 14-18 fully active.
    const now = new Date('2026-11-30T16:00:00Z');
    await prisma.activitySession.create({
      data: { userId: 'U1', workspaceId: WS, startTime: new Date('2026-11-30T11:00:00Z'), endTime: new Date('2026-11-30T15:00:00Z'), lastSeen: new Date('2026-11-30T15:00:00Z') },
    });
    await createExcuses({ workspaceId: WS, userId: 'U1', today: '2026-11-30', reason: 'doktor', createdBy: 'maya@example.com', targets: [{ date: '2026-12-01', startMin: h(14), endMin: h(18) }] });

    const day = await getWorkspaceDay(WS, '2026-11-30', now);
    const maya = day.people.find((p) => p.userId === 'U1')!;
    expect(maya.office.blocks.map((b) => b.status)).toEqual(['done']);

    const choices = await getExcuseChoices(WS, 'U1', now);
    expect(choices.some((c) => c.date === '2026-11-30')).toBe(false);
    const tue = choices.find((c) => c.date === '2026-12-01')!;
    expect(tue.status).toBe('excused');
    expect(tue.excuse?.reason).toBe('doktor');
  });
});

describe('canEditPerson', () => {
  it('lets people edit themselves and admins edit anyone', async () => {
    expect(await canEditPerson({ email: 'maya@example.com', isAdmin: false }, 'U1', WS)).toBe(true);
    expect(await canEditPerson({ email: 'maya@example.com', isAdmin: false }, 'U2', WS)).toBe(false);
    expect(await canEditPerson({ email: 'boss@example.com', isAdmin: true }, 'U2', WS)).toBe(true);
    expect(await canEditPerson({ email: 'boss@example.com', isAdmin: true }, 'U2', 'T_OTHER')).toBe(false);
  });
});

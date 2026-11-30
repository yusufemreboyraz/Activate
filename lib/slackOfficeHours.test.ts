import crypto from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma, resetDatabase } from '@/test/db';
import type { SlackOfficeApi } from './slackApi';

// A fake Slack: records every call, answers ok unless told otherwise.
const calls: { kind: string; args: unknown[] }[] = [];
let postError: string | null = null;
const fake: SlackOfficeApi = {
  async openView(...args) {
    calls.push({ kind: 'openView', args });
    return { ok: true };
  },
  async postMessage(...args) {
    calls.push({ kind: 'postMessage', args });
    return postError ? { ok: false, error: postError } : { ok: true, ts: `ts-${calls.length}` };
  },
  async updateMessage(...args) {
    calls.push({ kind: 'updateMessage', args });
    return { ok: true };
  },
};
vi.mock('@/lib/slackApi', () => ({ slackApiFor: async () => fake, createSlackOfficeApi: () => fake }));

const SECRET = 'test-signing-secret';
vi.stubEnv('SLACK_SIGNING_SECRET', SECRET);
vi.stubEnv('APP_BASE_URL', 'https://activate.test');

const { dueReminders, excuseModal, readExcuseView, sendDueReminders, refreshAnnouncement } = await import('./slackOfficeHours');
const { savePlan } = await import('./officeHoursData');
const { dateStringInZone, dayBounds } = await import('./time');

const WS = 'T1';
const h = (n: number) => n * 60;

async function call(body: string) {
  const { POST } = await import('@/app/api/slack/webhook/route');
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = 'v0=' + crypto.createHmac('sha256', SECRET).update(`v0:${ts}:${body}`).digest('hex');
  return POST(
    new Request('https://activate.test/api/slack/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-slack-request-timestamp': ts, 'x-slack-signature': sig },
      body,
    })
  );
}
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();

// Every weekday 00:00-24:00 so "today" always has a block, whatever the date.
async function planAllDay(userId: string) {
  const today = dateStringInZone(new Date());
  await savePlan({ workspaceId: WS, userId, today: '2026-01-01' < today ? '2026-01-01' : today, blocks: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMin: 0, endMin: 1440 })) });
}

beforeEach(async () => {
  calls.length = 0;
  postError = null;
  await resetDatabase();
  await prisma.workspace.create({ data: { id: WS, name: 'Test', botToken: 'enc:v1:x:y:z', excuseChannelId: 'C_EXCUSES' } });
  await prisma.userStatus.create({ data: { userId: 'U1', workspaceId: WS, name: 'Maya', email: 'maya@example.com', presence: 'away', updatedAt: new Date() } });
  await prisma.userStatus.create({ data: { userId: 'U9', workspaceId: WS, name: 'Admin', email: 'admin@example.com', presence: 'away', updatedAt: new Date() } });
});

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
  vi.unstubAllEnvs();
});

describe('excuseModal', () => {
  const choice = (date: string, startMin: number, endMin: number) =>
    ({ date, startMin, endMin, status: 'upcoming', base: 'upcoming', coveredMs: 0, ratio: 0, over: false, excuse: null }) as const;

  it('groups blocks by day, preselects one, and offers the channel', () => {
    const view = excuseModal({
      choices: [choice('2026-12-01', h(10), h(13)), choice('2026-12-01', h(14), h(18)), choice('2026-12-02', h(10), h(13))],
      today: '2026-11-30',
      meta: { teamId: WS, userId: 'U1' },
      preselect: '2026-12-01|840|1080',
      reason: 'sınav',
      hasChannel: true,
    }) as { blocks: { block_id?: string; label?: { text: string }; element?: { options?: unknown[]; initial_options?: { value: string }[]; initial_value?: string } }[] };
    const days = view.blocks.filter((b) => b.block_id?.startsWith('day_'));
    expect(days.map((d) => d.label?.text)).toEqual(['Yarın · 1 Aralık', 'Çarşamba · 2 Aralık']);
    expect(days[0]!.element!.options).toHaveLength(2);
    expect(days[0]!.element!.initial_options!.map((o) => o.value)).toEqual(['2026-12-01|840|1080']);
    expect(view.blocks.find((b) => b.block_id === 'reason')!.element!.initial_value).toBe('sınav');
    expect(view.blocks.some((b) => b.block_id === 'notify')).toBe(true);
  });

  it('reads a submission back', () => {
    const read = readExcuseView({
      private_metadata: JSON.stringify({ teamId: WS, userId: 'U1' }),
      state: {
        values: {
          day_2026_12_01: { pick: { selected_options: [{ value: '2026-12-01|600|780' }, { value: '2026-12-01|840|1080' }] } },
          reason: { reason: { value: 'sınav' } },
          notify: { notify: { selected_options: [{ value: 'yes' }] } },
        },
      },
    });
    expect(read.meta).toEqual({ teamId: WS, userId: 'U1' });
    expect(read.targets).toHaveLength(2);
    expect(read).toMatchObject({ reason: 'sınav', notify: true });
  });
});

describe('dueReminders', () => {
  const plans = new Map([['U1', [{ weekday: 1, startMin: h(14), endMin: h(18), validFrom: '2026-01-01', validTo: null }]]]);
  const base = { plans, excused: new Set<string>(), muted: new Set<string>(), sent: new Set<string>(), today: '2026-11-30' };
  const people = [{ userId: 'U1', presence: 'away' }];

  it('picks a block starting within ten minutes, once', () => {
    expect(dueReminders({ ...base, people, nowMin: h(14) - 8 })).toHaveLength(1);
    expect(dueReminders({ ...base, people, nowMin: h(14) - 12 })).toHaveLength(0); // too early
    expect(dueReminders({ ...base, people, nowMin: h(14) })).toHaveLength(0); // already started
    expect(dueReminders({ ...base, people, nowMin: h(14) - 8, sent: new Set(['U1|840']) })).toHaveLength(0);
  });

  it('skips people already active, excused or with reminders off', () => {
    expect(dueReminders({ ...base, people: [{ userId: 'U1', presence: 'active' }], nowMin: h(14) - 8 })).toHaveLength(0);
    expect(dueReminders({ ...base, people, nowMin: h(14) - 8, excused: new Set(['U1|840']) })).toHaveLength(0);
    expect(dueReminders({ ...base, people, nowMin: h(14) - 8, muted: new Set(['U1']) })).toHaveLength(0);
  });
});

describe('Slack: /activate mazeret and the modal', () => {
  it('opens the modal with the text as the reason', async () => {
    await planAllDay('U1');
    const res = await call(form({ command: '/activate', text: 'mazeret sınav günü', team_id: WS, user_id: 'U1', trigger_id: 'TRIG' }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
    const open = calls.find((c) => c.kind === 'openView')!;
    expect(open.args[0]).toBe('TRIG');
    expect(JSON.stringify(open.args[1])).toContain('sınav günü');
  });

  it('saves a submission for two blocks and announces it in the channel', async () => {
    const today = dateStringInZone(new Date());
    // Two blocks tomorrow-or-later so they are never already done.
    await savePlan({ workspaceId: WS, userId: 'U1', today: '2026-01-01', blocks: [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => [{ weekday, startMin: h(10), endMin: h(13) }, { weekday, startMin: h(14), endMin: h(18) }]) });
    const { addDays } = await import('./time');
    const day = addDays(today, 1);
    const payload = {
      type: 'view_submission',
      user: { id: 'U1', team_id: WS },
      team: { id: WS },
      view: {
        callback_id: 'office_excuse',
        private_metadata: JSON.stringify({ teamId: WS, userId: 'U1' }),
        state: {
          values: {
            [`day_${day}`]: { pick: { selected_options: [{ value: `${day}|600|780` }, { value: `${day}|840|1080` }] } },
            reason: { reason: { value: 'doktor randevusu' } },
            notify: { notify: { selected_options: [{ value: 'yes' }] } },
          },
        },
      },
    };
    const res = await call(form({ payload: JSON.stringify(payload) }));
    expect((await res.json()).response_action).toBe('update');
    expect(await prisma.officeHourExcuse.count({ where: { userId: 'U1', date: day } })).toBe(2);
    await vi.waitFor(async () => expect((await prisma.officeHourExcuse.findFirst({ where: { userId: 'U1' } }))?.slackTs).toBeTruthy());
    const post = calls.find((c) => c.kind === 'postMessage')!;
    expect(post.args[0]).toBe('C_EXCUSES');
    expect(String(post.args[1])).toContain('*Maya*');
    expect(String(post.args[1])).toContain('10:00–13:00, 14:00–18:00');

    // Deleting one rewrites the message with what is left.
    const one = (await prisma.officeHourExcuse.findFirst({ where: { userId: 'U1', startMin: 600 } }))!;
    await prisma.officeHourExcuse.delete({ where: { id: one.id } });
    await refreshAnnouncement(one);
    const update = calls.find((c) => c.kind === 'updateMessage')!;
    expect(String(update.args[2])).toContain('14:00–18:00');
    expect(String(update.args[2])).not.toContain('10:00–13:00');
  });

  it('keeps the modal open with an error when nothing is picked', async () => {
    await planAllDay('U1');
    const payload = {
      type: 'view_submission',
      user: { id: 'U1', team_id: WS },
      team: { id: WS },
      view: { callback_id: 'office_excuse', private_metadata: JSON.stringify({ teamId: WS, userId: 'U1' }), state: { values: { day_x: { pick: { selected_options: [] } }, reason: { reason: { value: 'x' } } } } },
    };
    const json = await (await call(form({ payload: JSON.stringify(payload) }))).json();
    expect(json.response_action).toBe('errors');
    expect(json.errors.day_x).toBeTruthy();
  });

  it('refuses a submission made by someone else', async () => {
    const payload = {
      type: 'view_submission',
      user: { id: 'U9', team_id: WS },
      team: { id: WS },
      view: { callback_id: 'office_excuse', private_metadata: JSON.stringify({ teamId: WS, userId: 'U1' }), state: { values: {} } },
    };
    const json = await (await call(form({ payload: JSON.stringify(payload) }))).json();
    expect(json.response_action).toBe('errors');
    expect(await prisma.officeHourExcuse.count()).toBe(0);
  });

  it('opens the modal from the reminder button with that block ticked', async () => {
    await planAllDay('U1');
    const today = dateStringInZone(new Date());
    const payload = { type: 'block_actions', trigger_id: 'TRIG2', user: { id: 'U1', team_id: WS }, team: { id: WS }, actions: [{ action_id: 'excuse_open', value: `${today}|0|1440` }] };
    const res = await call(form({ payload: JSON.stringify(payload) }));
    expect(res.status).toBe(200);
    const open = calls.find((c) => c.kind === 'openView')!;
    expect(open.args[0]).toBe('TRIG2');
  });
});

describe('Slack: /activate kanal', () => {
  it('lets an admin pick the channel and refuses everyone else', async () => {
    const refused = await (await call(form({ command: '/activate', text: 'kanal', team_id: WS, user_id: 'U1', channel_id: 'C_NEW' }))).json();
    expect(refused.text).toContain('yalnızca');
    const ok = await (await call(form({ command: '/activate', text: 'kanal', team_id: WS, user_id: 'U9', channel_id: 'C_NEW' }))).json();
    expect(ok.text).toContain('Tamam');
    expect((await prisma.workspace.findUnique({ where: { id: WS } }))!.excuseChannelId).toBe('C_NEW');
  });

  it('explains how to invite the bot when it is not in the channel', async () => {
    postError = 'not_in_channel';
    const json = await (await call(form({ command: '/activate', text: 'kanal', team_id: WS, user_id: 'U9', channel_id: 'C_PRIV' }))).json();
    expect(json.text).toContain('/invite @Activate');
    expect((await prisma.workspace.findUnique({ where: { id: WS } }))!.excuseChannelId).toBe('C_EXCUSES');
  });
});

describe('sendDueReminders', () => {
  it('sends one DM per office hour starting soon, never twice', async () => {
    // 13:52 Istanbul today; the office hour starts at 14:00.
    const today = dateStringInZone(new Date());
    const now = new Date(dayBounds(today).start.getTime() + (h(13) + 52) * 60_000);
    await savePlan({ workspaceId: WS, userId: 'U1', today: '2026-01-01', blocks: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMin: h(14), endMin: h(16) })) });
    await sendDueReminders(now);
    await sendDueReminders(now);
    const dms = calls.filter((c) => c.kind === 'postMessage' && c.args[0] === 'U1');
    expect(dms).toHaveLength(1);
    expect(String(dms[0]!.args[1])).toContain('Ofis saatin 10 dakika içinde başlıyor: 14:00–16:00');
    // The admin has no plan, so no DM.
    expect(calls.filter((c) => c.kind === 'postMessage' && c.args[0] === 'U9')).toHaveLength(0);
  });

  it('sends nothing to someone already active', async () => {
    const today = dateStringInZone(new Date());
    const now = new Date(dayBounds(today).start.getTime() + (h(13) + 52) * 60_000);
    await prisma.userStatus.update({ where: { userId: 'U1' }, data: { presence: 'active' } });
    await savePlan({ workspaceId: WS, userId: 'U1', today: '2026-01-01', blocks: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMin: h(14), endMin: h(16) })) });
    await sendDueReminders(now);
    expect(calls.filter((c) => c.kind === 'postMessage')).toHaveLength(0);
  });
});

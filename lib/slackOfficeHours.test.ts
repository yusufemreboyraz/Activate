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
  async updateView(...args) {
    calls.push({ kind: 'updateView', args });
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
  const choices = [choice('2026-12-01', h(10), h(13)), choice('2026-12-01', h(14), h(18)), choice('2026-12-02', h(10), h(13))];
  type View = {
    private_metadata: string;
    blocks: { type: string; block_id?: string; label?: { text: string }; elements?: { action_id?: string; initial_option?: { value: string } }[]; element?: { options?: unknown[]; initial_options?: { value: string }[]; initial_value?: string } }[];
  };
  const days = (v: View) => v.blocks.filter((b) => b.block_id?.startsWith('day_'));
  const when = (v: View) => v.blocks.find((b) => b.block_id === 'when')!.elements![0]!.initial_option!.value;

  it('opened from one hour, shows that day with only that hour ticked', () => {
    const view = excuseModal({ choices, today: '2026-11-30', meta: { teamId: WS, userId: 'U1' }, preselect: '2026-12-01|840|1080', reason: 'sınav', hasChannel: true }) as View;
    expect(when(view)).toBe('tomorrow');
    expect(days(view).map((d) => d.label?.text)).toEqual(['Yarın · 1 Aralık']);
    expect(days(view)[0]!.element!.options).toHaveLength(2);
    expect(days(view)[0]!.element!.initial_options!.map((o) => o.value)).toEqual(['2026-12-01|840|1080']);
    expect(view.blocks.find((b) => b.block_id === 'reason')!.element!.initial_value).toBe('sınav');
    expect(view.blocks.some((b) => b.block_id === 'quick')).toBe(true);
    expect(view.blocks.some((b) => b.block_id === 'notify')).toBe(true);
    expect(JSON.parse(view.private_metadata)).toEqual({ teamId: WS, userId: 'U1', preset: 'tomorrow', from: '2026-12-01', to: '2026-12-01', rev: 0 });
  });

  it('opened plainly, starts on the first day with something to excuse, every hour ticked', () => {
    const view = excuseModal({ choices, today: '2026-11-30', meta: { teamId: WS, userId: 'U1' }, hasChannel: false }) as View;
    expect(when(view)).toBe('tomorrow');
    expect(days(view)[0]!.element!.initial_options).toHaveLength(2);
    expect(view.blocks.some((b) => b.block_id === 'notify')).toBe(false);
  });

  it('"7 gün" ticks every hour from today on; a date range shows date pickers', () => {
    const week = excuseModal({ choices, today: '2026-11-30', meta: { teamId: WS, userId: 'U1', preset: 'week', rev: 3 }, hasChannel: false }) as View;
    expect(days(week).map((d) => d.block_id)).toEqual(['day_2026-12-01_3', 'day_2026-12-02_3']);
    expect(days(week).flatMap((d) => d.element!.initial_options!)).toHaveLength(3);
    expect(week.blocks.some((b) => b.block_id?.startsWith('dates_'))).toBe(false);

    const custom = excuseModal({ choices, today: '2026-11-30', meta: { teamId: WS, userId: 'U1', preset: 'custom', from: '2026-12-02', to: '2026-12-02', rev: 1 }, hasChannel: false }) as View;
    expect(custom.blocks.find((b) => b.block_id === 'dates_1')!.elements!.map((e) => e.action_id)).toEqual(['excuse_from', 'excuse_to']);
    expect(days(custom).map((d) => d.label?.text)).toEqual(['Çarşamba · 2 Aralık']);
  });

  it('says so when the range has no office hours', () => {
    const view = excuseModal({ choices, today: '2026-11-30', meta: { teamId: WS, userId: 'U1', preset: 'today' }, hasChannel: false }) as View;
    expect(days(view)).toHaveLength(0);
    expect(JSON.stringify(view.blocks)).toContain('Bu tarihlerde mazeret yazılacak ofis saatin yok.');
  });

  it('shows how an excused hour is going, not "mazeretli", with its excuse beside it', () => {
    const excused = { ...choice('2026-11-30', h(10), h(13)), status: 'excused', base: 'partial', over: true, ratio: 0.5, excuse: { id: 'e', groupId: 'g', date: '2026-11-30', startMin: h(10), endMin: h(13), reason: 'sınav', createdBy: 'x' } } as const;
    const view = excuseModal({ choices: [excused], today: '2026-11-30', meta: { teamId: WS, userId: 'U1' }, hasChannel: false });
    const text = JSON.stringify(view);
    expect(text).toContain('10:00–13:00 · kısmen · şu anki mazeret: “sınav”');
    expect(text).not.toContain('mazeretli');
  });

  it('reads a submission back; your own words win over a quick reason', () => {
    const state = (reason: string | null, quick: string | null) => ({
      private_metadata: JSON.stringify({ teamId: WS, userId: 'U1', preset: 'week', from: '2026-11-30', to: '2026-12-07', rev: 2 }),
      state: {
        values: {
          'day_2026-12-01_2': { pick: { selected_options: [{ value: '2026-12-01|600|780' }, { value: '2026-12-01|840|1080' }] } },
          quick: { quick: { selected_option: quick ? { value: quick } : null } },
          reason: { reason: { value: reason } },
          notify: { notify: { selected_options: [{ value: 'yes' }] } },
        },
      },
    });
    const read = readExcuseView(state('  ', 'Hastayım'));
    expect(read.meta).toEqual({ teamId: WS, userId: 'U1', preset: 'week', from: '2026-11-30', to: '2026-12-07', rev: 2 });
    expect(read.targets).toHaveLength(2);
    expect(read).toMatchObject({ reason: 'Hastayım', notify: true });
    expect(readExcuseView(state('Doktordayım', 'Hastayım')).reason).toBe('Doktordayım');
    expect(readExcuseView(state(null, null)).reason).toBe('');
  });
});

describe('dueReminders', () => {
  const plans = new Map([['U1', [{ weekday: 1, startMin: h(14), endMin: h(18), validFrom: '2026-01-01', validTo: null }]]]);
  const base = { plans, excused: new Set<string>(), muted: new Set<string>(), sent: new Set<string>(), today: '2026-11-30' };
  const people = [{ userId: 'U1', presence: 'away' }];

  it('picks a block starting within fifteen minutes, once', () => {
    expect(dueReminders({ ...base, people, nowMin: h(14) - 8 })).toHaveLength(1);
    expect(dueReminders({ ...base, people, nowMin: h(14) - 15 })).toHaveLength(1); // the 15th minute counts
    expect(dueReminders({ ...base, people, nowMin: h(14) - 16 })).toHaveLength(0); // too early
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
            [`day_${day}_0`]: { pick: { selected_options: [{ value: `${day}|600|780` }, { value: `${day}|840|1080` }] } },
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

describe('Slack: picking dates in the open modal', () => {
  const modalAction = (userId: string, action: Record<string, unknown>, values: Record<string, unknown> = {}) => ({
    type: 'block_actions',
    user: { id: userId, team_id: WS },
    team: { id: WS },
    actions: [action],
    view: {
      id: 'V1',
      hash: 'H1',
      callback_id: 'office_excuse',
      private_metadata: JSON.stringify({ teamId: WS, userId: 'U1', preset: 'today', from: dateStringInZone(new Date()), to: dateStringInZone(new Date()), rev: 0 }),
      state: { values },
    },
  });

  it('redraws the modal for "7 gün", ticking every hour and keeping what was written', async () => {
    await planAllDay('U1');
    const payload = modalAction('U1', { action_id: 'excuse_when', selected_option: { value: 'week' } }, { reason: { reason: { value: 'tatil' } } });
    const res = await call(form({ payload: JSON.stringify(payload) }));
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(calls.some((c) => c.kind === 'updateView')).toBe(true));
    const update = calls.find((c) => c.kind === 'updateView')!;
    expect(update.args.slice(0, 2)).toEqual(['V1', 'H1']);
    const view = update.args[2] as { private_metadata: string; blocks: { block_id?: string; element?: { initial_options?: unknown[]; initial_value?: string } }[] };
    const meta = JSON.parse(view.private_metadata);
    expect(meta).toMatchObject({ preset: 'week', rev: 1 });
    const dayBlocks = view.blocks.filter((b) => b.block_id?.startsWith('day_'));
    // Today (its all-day hour is under way, not done) through 7 days ahead.
    expect(dayBlocks.length).toBe(8);
    expect(dayBlocks.every((b) => b.block_id!.endsWith('_1') && b.element!.initial_options!.length === 1)).toBe(true);
    expect(view.blocks.find((b) => b.block_id === 'reason')!.element!.initial_value).toBe('tatil');
  });

  it('moves the range with the date pickers', async () => {
    await planAllDay('U1');
    const { addDays } = await import('./time');
    const day = addDays(dateStringInZone(new Date()), 3);
    await call(form({ payload: JSON.stringify(modalAction('U1', { action_id: 'excuse_from', selected_date: day })) }));
    await vi.waitFor(() => expect(calls.some((c) => c.kind === 'updateView')).toBe(true));
    const view = calls.find((c) => c.kind === 'updateView')!.args[2] as { private_metadata: string; blocks: { block_id?: string }[] };
    // The start moved past the old end, so the end follows it.
    expect(JSON.parse(view.private_metadata)).toMatchObject({ preset: 'custom', from: day, to: day });
    expect(view.blocks.filter((b) => b.block_id?.startsWith('day_')).map((b) => b.block_id)).toEqual([`day_${day}_1`]);
    expect(view.blocks.some((b) => b.block_id === 'dates_1')).toBe(true);
  });

  it('ignores a modal that belongs to someone else', async () => {
    await planAllDay('U1');
    await call(form({ payload: JSON.stringify(modalAction('U9', { action_id: 'excuse_when', selected_option: { value: 'week' } })) }));
    await new Promise((r) => setTimeout(r, 200));
    expect(calls.some((c) => c.kind === 'updateView')).toBe(false);
  });

  it('saves a quick reason on its own', async () => {
    await planAllDay('U1');
    const { addDays } = await import('./time');
    const day = addDays(dateStringInZone(new Date()), 1);
    const payload = {
      type: 'view_submission',
      user: { id: 'U1', team_id: WS },
      team: { id: WS },
      view: {
        callback_id: 'office_excuse',
        private_metadata: JSON.stringify({ teamId: WS, userId: 'U1' }),
        state: { values: { [`day_${day}_0`]: { pick: { selected_options: [{ value: `${day}|0|1440` }] } }, quick: { quick: { selected_option: { value: 'İzinliyim' } } }, reason: { reason: { value: null } } } },
      },
    };
    const json = await (await call(form({ payload: JSON.stringify(payload) }))).json();
    expect(json.response_action).toBe('update');
    expect((await prisma.officeHourExcuse.findFirst({ where: { userId: 'U1', date: day } }))?.reason).toBe('İzinliyim');
  });

  it('asks for a reason when neither a quick one nor your own words were given', async () => {
    await planAllDay('U1');
    const { addDays } = await import('./time');
    const day = addDays(dateStringInZone(new Date()), 1);
    const payload = {
      type: 'view_submission',
      user: { id: 'U1', team_id: WS },
      team: { id: WS },
      view: { callback_id: 'office_excuse', private_metadata: JSON.stringify({ teamId: WS, userId: 'U1' }), state: { values: { [`day_${day}_0`]: { pick: { selected_options: [{ value: `${day}|0|1440` }] } } } } },
    };
    const json = await (await call(form({ payload: JSON.stringify(payload) }))).json();
    expect(json.response_action).toBe('errors');
    expect(json.errors.reason).toBeTruthy();
    expect(await prisma.officeHourExcuse.count()).toBe(0);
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
    expect(String(dms[0]!.args[1])).toContain('Ofis saatin 15 dakika içinde başlıyor: 14:00–16:00');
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

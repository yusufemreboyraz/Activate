// Office hours in Slack: the excuse modal (`/activate mazeret`, the reminder
// button), excuse announcements in a channel, and reminders before an office
// hour starts. Slack text is Turkish: slash commands carry no locale.
// Server-only.
import { after } from 'next/server';
import { getExcuseChoices } from '@/lib/dashboard';
import { addDays, dateStringInZone, dayBounds } from '@/lib/time';
import { formatter, messages } from '@/lib/i18n';
import { prisma } from '@/lib/prisma';
import { MAX_REASON, formatRange, planForDate, type BlockDay, type PlanBlock, type TimeRange } from '@/lib/officeHours';
import { createExcuses, loadPlans, type ExcuseError, type ExcuseTarget } from '@/lib/officeHoursData';
import { slackApiFor, type SlackBlock, type SlackView } from '@/lib/slackApi';

const MIN = 60_000;
export const EXCUSE_CALLBACK = 'office_excuse';
export const EXCUSE_ACTION = 'excuse_open';
// A reminder goes out once, during the cron run that falls in this many
// minutes before the office hour starts.
export const REMIND_BEFORE_MIN = 10;

const t = messages('tr');
const f = formatter('tr');

// Runs `fn` after the response is sent; outside a request (tests, scripts) it
// just runs now.
export function later(fn: () => Promise<unknown>): void {
  const safe = () => fn().catch((err) => console.error('office hours background task failed:', err));
  try {
    after(safe);
  } catch {
    void safe();
  }
}

export function dayLabel(date: string, today: string): string {
  return t.office.dayName(date, today, addDays(today, 1), addDays(today, -1), f.weekday(date), f.dayMonth(date));
}

const targetKey = (b: { date: string; startMin: number; endMin: number }) => `${b.date}|${b.startMin}|${b.endMin}`;

function appUrl(path: string): string | null {
  const base = process.env.APP_BASE_URL?.replace(/\/+$/, '');
  return base ? `${base}${path}` : null;
}

// ---- The excuse modal ----------------------------------------------------

export interface ExcuseModalMeta {
  teamId: string;
  userId: string;
}

// One checkbox group per day (Slack allows 10 options per group), the reason,
// and whether to announce it in the team's channel.
export function excuseModal(input: {
  choices: BlockDay[];
  today: string;
  meta: ExcuseModalMeta;
  preselect?: string | null;
  reason?: string;
  hasChannel: boolean;
}): SlackView {
  const base = {
    type: 'modal',
    callback_id: EXCUSE_CALLBACK,
    private_metadata: JSON.stringify(input.meta),
    title: { type: 'plain_text', text: 'Mazeret yaz' },
    close: { type: 'plain_text', text: 'Vazgeç' },
  };
  if (input.choices.length === 0) {
    return {
      ...base,
      blocks: [{ type: 'section', text: { type: 'mrkdwn', text: t.office.excuseForm.none } }],
    };
  }

  const days: { date: string; items: BlockDay[] }[] = [];
  for (const c of input.choices) {
    const last = days[days.length - 1];
    if (last && last.date === c.date) last.items.push(c);
    else days.push({ date: c.date, items: [c] });
  }

  const blocks: SlackBlock[] = [
    { type: 'section', text: { type: 'mrkdwn', text: 'Yapamayacağın (ya da yapamadığın) ofis saatlerini seç. Ekipteki herkes görür.' } },
  ];
  for (const d of days.slice(0, 20)) {
    const options = d.items.slice(0, 10).map((c) => {
      const status = c.status === 'upcoming' || c.status === 'excused' ? '' : ` · ${t.office.status[c.status]}`;
      const current = c.excuse ? ` · şu anki mazeret: ${c.excuse.reason}` : '';
      return { text: { type: 'plain_text', text: `${formatRange(c)}${status}${current}`.slice(0, 75) }, value: targetKey(c) };
    });
    const initial = options.filter((o) => o.value === input.preselect);
    blocks.push({
      type: 'input',
      block_id: `day_${d.date}`,
      optional: true,
      label: { type: 'plain_text', text: dayLabel(d.date, input.today) },
      element: { type: 'checkboxes', action_id: 'pick', options, ...(initial.length ? { initial_options: initial } : {}) },
    });
  }
  blocks.push({
    type: 'input',
    block_id: 'reason',
    label: { type: 'plain_text', text: 'Mazeret' },
    element: {
      type: 'plain_text_input',
      action_id: 'reason',
      multiline: true,
      max_length: MAX_REASON,
      placeholder: { type: 'plain_text', text: t.office.excuseForm.placeholder },
      ...(input.reason ? { initial_value: input.reason.slice(0, MAX_REASON) } : {}),
    },
  });
  if (input.hasChannel) {
    const option = { text: { type: 'plain_text', text: 'Ekip kanalına da yaz' }, value: 'yes' };
    blocks.push({
      type: 'input',
      block_id: 'notify',
      optional: true,
      label: { type: 'plain_text', text: 'Kanal' },
      element: { type: 'checkboxes', action_id: 'notify', options: [option], initial_options: [option] },
    });
  }
  return { ...base, submit: { type: 'plain_text', text: 'Mazereti ekle' }, blocks };
}

type ViewState = Record<string, Record<string, { selected_options?: { value: string }[]; value?: string | null }>>;

export function readExcuseView(view: { private_metadata?: string; state?: { values?: ViewState } }): {
  meta: ExcuseModalMeta | null;
  targets: ExcuseTarget[];
  reason: string;
  notify: boolean;
  firstDayBlock: string | null;
} {
  let meta: ExcuseModalMeta | null = null;
  try {
    const m = JSON.parse(view.private_metadata ?? '');
    if (typeof m?.teamId === 'string' && typeof m?.userId === 'string') meta = { teamId: m.teamId, userId: m.userId };
  } catch {
    /* no metadata */
  }
  const values = view.state?.values ?? {};
  const targets: ExcuseTarget[] = [];
  let firstDayBlock: string | null = null;
  for (const [blockId, actions] of Object.entries(values)) {
    if (!blockId.startsWith('day_')) continue;
    firstDayBlock ??= blockId;
    for (const o of actions.pick?.selected_options ?? []) {
      const [date, start, end] = o.value.split('|');
      targets.push({ date: date!, startMin: Number(start), endMin: Number(end) });
    }
  }
  return {
    meta,
    targets,
    reason: values.reason?.reason?.value ?? '',
    notify: (values.notify?.notify?.selected_options?.length ?? 0) > 0,
    firstDayBlock,
  };
}

// Opens the modal for a Slack user. Returns Slack's error code on failure.
export async function openExcuseModal(input: {
  teamId: string;
  userId: string;
  triggerId: string;
  preselect?: string | null;
  reason?: string;
  now?: Date;
}): Promise<string | null> {
  const now = input.now ?? new Date();
  const [api, ws, choices] = await Promise.all([
    slackApiFor(input.teamId),
    prisma.workspace.findUnique({ where: { id: input.teamId }, select: { excuseChannelId: true } }),
    getExcuseChoices(input.teamId, input.userId, now),
  ]);
  if (!api) return 'not_connected';
  const view = excuseModal({
    choices,
    today: dateStringInZone(now),
    meta: { teamId: input.teamId, userId: input.userId },
    preselect: input.preselect,
    reason: input.reason,
    hasChannel: Boolean(ws?.excuseChannelId),
  });
  const res = await api.openView(input.triggerId, view);
  return res.ok ? null : res.error ?? 'unknown';
}

const ERROR_TEXT: Record<ExcuseError, string> = {
  empty: t.office.excuseForm.errors.empty,
  reason: t.office.excuseForm.errors.reason,
  block: t.office.excuseForm.errors.block,
};

// Handles the modal's submit. Returns the Slack response body: validation
// errors keep the modal open; success swaps it for a short confirmation.
export async function submitExcuseView(payload: {
  user?: { id?: string; team_id?: string };
  team?: { id?: string };
  view?: { private_metadata?: string; state?: { values?: ViewState } };
}, now = new Date()): Promise<Record<string, unknown>> {
  const read = readExcuseView(payload.view ?? {});
  const userId = payload.user?.id;
  const teamId = payload.team?.id ?? payload.user?.team_id;
  if (!read.meta || read.meta.userId !== userId || read.meta.teamId !== teamId) {
    return { response_action: 'errors', errors: { reason: 'Bu pencere başka bir kişiye ait.' } };
  }
  const status = await prisma.userStatus.findUnique({ where: { userId: read.meta.userId }, select: { workspaceId: true, email: true, isMember: true } });
  if (!status || status.workspaceId !== read.meta.teamId || !status.isMember) {
    return { response_action: 'errors', errors: { reason: 'Activate seni bu ekipte henüz görmüyor.' } };
  }
  const result = await createExcuses({
    workspaceId: read.meta.teamId,
    userId: read.meta.userId,
    targets: read.targets,
    reason: read.reason,
    createdBy: status.email ?? `${read.meta.userId}@slack`,
    today: dateStringInZone(now),
  });
  if (!result.ok) {
    const field = result.error === 'reason' ? 'reason' : read.firstDayBlock ?? 'reason';
    return { response_action: 'errors', errors: { [field]: ERROR_TEXT[result.error] } };
  }
  if (read.notify) later(() => announceExcuse(result.groupId));
  const lines = result.targets.map((x) => `• ${dayLabel(x.date, dateStringInZone(now))} ${formatRange(x)}`).join('\n');
  return {
    response_action: 'update',
    view: {
      type: 'modal',
      title: { type: 'plain_text', text: 'Mazeret eklendi' },
      close: { type: 'plain_text', text: 'Tamam' },
      blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `${lines}\n> ${escape(read.reason.trim())}` } }],
    },
  };
}

// ---- Channel announcements ----------------------------------------------

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function announcementText(name: string, rows: { date: string; startMin: number; endMin: number }[], reason: string, today: string, withdrawn: boolean): string {
  const byDay = new Map<string, TimeRange[]>();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)) {
    byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  }
  const when = [...byDay].map(([d, rs]) => `${dayLabel(d, today)} ${rs.map(formatRange).join(', ')}`).join('; ');
  const body = `*${escape(name)}* ofis saati için mazeret yazdı · ${when}\n> ${escape(reason)}`;
  return withdrawn ? `~${body.replace(/\n> /, ' — ')}~ (geri alındı)` : body;
}

// Posts a new excuse group to the workspace's channel and remembers the message.
export async function announceExcuse(groupId: string, now = new Date()): Promise<void> {
  const rows = await prisma.officeHourExcuse.findMany({ where: { groupId } });
  const first = rows[0];
  if (!first) return;
  const [ws, person, api] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: first.workspaceId }, select: { excuseChannelId: true } }),
    prisma.userStatus.findUnique({ where: { userId: first.userId }, select: { realName: true, name: true } }),
    slackApiFor(first.workspaceId),
  ]);
  if (!ws?.excuseChannelId || !api) return;
  const text = announcementText(person?.realName || person?.name || first.userId, rows, first.reason, dateStringInZone(now), false);
  const link = appUrl(`/office-hours?w=${first.workspaceId}`);
  const blocks: SlackBlock[] = [
    { type: 'section', text: { type: 'mrkdwn', text } },
    ...(link ? [{ type: 'context', elements: [{ type: 'mrkdwn', text: `<${link}|Activate’te ofis saatleri>` }] }] : []),
  ];
  const res = await api.postMessage(ws.excuseChannelId, text, blocks);
  if (!res.ok || !res.ts) {
    console.error(`excuse announcement failed in ${first.workspaceId}: ${res.error}`);
    return;
  }
  await prisma.officeHourExcuse.updateMany({ where: { groupId }, data: { slackChannel: ws.excuseChannelId, slackTs: res.ts } });
}

// After an excuse is deleted: rewrite its announcement with what is left of the
// group, or strike it through when nothing is.
export async function refreshAnnouncement(deleted: { groupId: string; userId: string; workspaceId: string; reason: string; date: string; startMin: number; endMin: number; slackChannel: string | null; slackTs: string | null }, now = new Date()): Promise<void> {
  if (!deleted.slackChannel || !deleted.slackTs) return;
  const [rest, person, api] = await Promise.all([
    prisma.officeHourExcuse.findMany({ where: { groupId: deleted.groupId } }),
    prisma.userStatus.findUnique({ where: { userId: deleted.userId }, select: { realName: true, name: true } }),
    slackApiFor(deleted.workspaceId),
  ]);
  if (!api) return;
  const name = person?.realName || person?.name || deleted.userId;
  const today = dateStringInZone(now);
  const text = rest.length ? announcementText(name, rest, deleted.reason, today, false) : announcementText(name, [deleted], deleted.reason, today, true);
  const res = await api.updateMessage(deleted.slackChannel, deleted.slackTs, text, [{ type: 'section', text: { type: 'mrkdwn', text } }]);
  if (!res.ok) console.error(`excuse announcement update failed: ${res.error}`);
}

// ---- Reminders -----------------------------------------------------------

export interface ReminderCandidate {
  userId: string;
  presence: string | null;
}

// Office hours starting within the next REMIND_BEFORE_MIN minutes that should
// get a reminder: no excuse yet, the person is not already active on Slack,
// reminders not turned off, and none sent before.
export function dueReminders(input: {
  people: ReminderCandidate[];
  plans: Map<string, PlanBlock[]>;
  excused: Set<string>; // "userId|startMin" for today
  muted: Set<string>; // userIds with reminders off
  sent: Set<string>; // "userId|startMin" already reminded today
  today: string;
  nowMin: number;
}): { userId: string; block: TimeRange }[] {
  const out: { userId: string; block: TimeRange }[] = [];
  for (const p of input.people) {
    if (p.presence === 'active' || input.muted.has(p.userId)) continue;
    for (const b of planForDate(input.plans.get(p.userId) ?? [], input.today)) {
      if (b.startMin <= input.nowMin || b.startMin > input.nowMin + REMIND_BEFORE_MIN) continue;
      const key = `${p.userId}|${b.startMin}`;
      if (input.excused.has(key) || input.sent.has(key)) continue;
      out.push({ userId: p.userId, block: b });
    }
  }
  return out;
}

export function reminderMessage(block: TimeRange, date: string, workspaceId: string): { text: string; blocks: SlackBlock[] } {
  // No clock-time suffix ("14:00'te" / "10:00'da"): Turkish picks it by sound.
  const text = `Ofis saatin ${REMIND_BEFORE_MIN} dakika içinde başlıyor: ${formatRange(block)}.`;
  const link = appUrl(`/office-hours?w=${workspaceId}`);
  return {
    text,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `⏰ ${text}\nYapamayacaksan bir mazeret yaz; ekip görür.` } },
      {
        type: 'actions',
        elements: [
          { type: 'button', action_id: EXCUSE_ACTION, text: { type: 'plain_text', text: 'Mazeret yaz' }, value: targetKey({ date, ...block }) },
          ...(link ? [{ type: 'button', action_id: 'open_office_hours', text: { type: 'plain_text', text: 'Activate’te aç' }, url: link }] : []),
        ],
      },
      { type: 'context', elements: [{ type: 'mrkdwn', text: 'Hatırlatmaları Activate’te “Saatlerimi düzenle” sayfasından kapatabilirsin.' }] },
    ],
  };
}

// Called by the presence cron after each sync.
export async function sendDueReminders(now = new Date()): Promise<{ workspaceId: string; sent: number; failed: number }[]> {
  const today = dateStringInZone(now);
  const nowMin = (now.getTime() - dayBounds(today).start.getTime()) / MIN;
  const workspaces = await prisma.workspace.findMany({ where: { status: 'active' }, select: { id: true } });
  const results = [];
  for (const ws of workspaces) {
    const [people, plans, excuses, prefs, sentRows] = await Promise.all([
      prisma.userStatus.findMany({ where: { workspaceId: ws.id, isMember: true }, select: { userId: true, presence: true } }),
      loadPlans(ws.id, today, today),
      prisma.officeHourExcuse.findMany({ where: { workspaceId: ws.id, date: today }, select: { userId: true, startMin: true, endMin: true } }),
      prisma.officeHourPrefs.findMany({ where: { remind: false }, select: { userId: true } }),
      prisma.officeHourReminder.findMany({ where: { date: today }, select: { userId: true, startMin: true } }),
    ]);
    if (plans.size === 0) continue;
    const excused = new Set<string>();
    for (const e of excuses) {
      for (const b of planForDate(plans.get(e.userId) ?? [], today)) {
        if (e.startMin < b.endMin && e.endMin > b.startMin) excused.add(`${e.userId}|${b.startMin}`);
      }
    }
    const due = dueReminders({
      people,
      plans,
      excused,
      muted: new Set(prefs.map((p) => p.userId)),
      sent: new Set(sentRows.map((r) => `${r.userId}|${r.startMin}`)),
      today,
      nowMin,
    });
    let sent = 0;
    let failed = 0;
    if (due.length === 0) {
      results.push({ workspaceId: ws.id, sent, failed });
      continue;
    }
    const api = await slackApiFor(ws.id);
    if (!api) continue;
    for (const d of due) {
      // Claim it first: a concurrent run cannot send the same reminder twice.
      const claimed = await prisma.officeHourReminder.createMany({ data: [{ userId: d.userId, date: today, startMin: d.block.startMin }], skipDuplicates: true });
      if (claimed.count === 0) continue;
      const msg = reminderMessage(d.block, today, ws.id);
      const res = await api.postMessage(d.userId, msg.text, msg.blocks);
      if (res.ok) sent++;
      else {
        failed++;
        console.error(`office hour reminder to ${d.userId} failed: ${res.error}`);
      }
    }
    results.push({ workspaceId: ws.id, sent, failed });
  }
  return results;
}

export { targetKey };

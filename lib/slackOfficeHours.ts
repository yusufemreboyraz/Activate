// Office hours in Slack: the excuse modal (`/activate mazeret`, the reminder
// button), excuse announcements in a channel, and reminders before an office
// hour starts. Slack text is Turkish: slash commands carry no locale.
// Server-only.
import { after } from 'next/server';
import { getExcuseChoices } from '@/lib/dashboard';
import { addDays, dateStringInZone, dayBounds, isDateString } from '@/lib/time';
import { formatter, messages } from '@/lib/i18n';
import { prisma } from '@/lib/prisma';
import { MAX_REASON, clampRange, excuseWindow, formatRange, inDateRange, planForDate, type BlockDay, type PlanBlock, type TimeRange } from '@/lib/officeHours';
import { createExcuses, loadPlans, type ExcuseError, type ExcuseTarget } from '@/lib/officeHoursData';
import { slackApiFor, type SlackBlock, type SlackView } from '@/lib/slackApi';

const MIN = 60_000;
export const EXCUSE_CALLBACK = 'office_excuse';
export const EXCUSE_ACTION = 'excuse_open';
// A reminder goes out once, during the cron run that falls in this many
// minutes before the office hour starts.
export const REMIND_BEFORE_MIN = 15;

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
//
// The same steps as the web dialog (components/office/ExcuseDialog.tsx):
// when (today, tomorrow, the next 7 days or a date range), the office hours in
// that range, all ticked, then why (a quick reason or your own words). Picking
// another range sends a block action and the modal is redrawn (views.update);
// the range lives in private_metadata, and `rev` changes the hour blocks' ids so
// Slack draws the new ticks instead of keeping the old ones.

export const EXCUSE_WHEN = 'excuse_when';
export const EXCUSE_FROM = 'excuse_from';
export const EXCUSE_TO = 'excuse_to';
export const EXCUSE_RANGE_ACTIONS = [EXCUSE_WHEN, EXCUSE_FROM, EXCUSE_TO];

export type ExcusePreset = 'today' | 'tomorrow' | 'week' | 'custom';
const PRESETS: ExcusePreset[] = ['today', 'tomorrow', 'week', 'custom'];

export interface ExcuseModalMeta {
  teamId: string;
  userId: string;
  preset?: ExcusePreset;
  from?: string;
  to?: string;
  rev?: number;
}

// The dates a preset stands for.
export function presetRange(preset: ExcusePreset, today: string, custom?: { from: string; to: string }): { from: string; to: string } {
  const window = excuseWindow(today);
  const last = window[window.length - 1] ?? today;
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'tomorrow') return { from: addDays(today, 1), to: addDays(today, 1) };
  if (preset === 'week') return { from: today, to: last };
  return clampRange(custom?.from ?? today, custom?.to ?? custom?.from ?? today, window);
}

const presetFor = (date: string, today: string): ExcusePreset => (date === today ? 'today' : date === addDays(today, 1) ? 'tomorrow' : 'custom');

const plain = (text: string) => ({ type: 'plain_text', text });
const option = (text: string, value: string) => ({ text: plain(text.slice(0, 75)), value });

export function excuseModal(input: {
  choices: BlockDay[];
  today: string;
  meta: ExcuseModalMeta;
  preselect?: string | null; // one hour, from the reminder button
  reason?: string;
  quick?: string | null;
  notify?: boolean;
  hasChannel: boolean;
}): SlackView {
  const ex = t.office.excuseForm;
  const today = input.today;

  // Where the range starts: what the metadata says, else the hour asked for,
  // else the first day that has something to excuse.
  const hit = input.preselect ? input.choices.find((c) => targetKey(c) === input.preselect) ?? null : null;
  let preset = input.meta.preset;
  let range: { from: string; to: string };
  if (preset) {
    range = presetRange(preset, today, input.meta.from ? { from: input.meta.from, to: input.meta.to ?? input.meta.from } : undefined);
  } else {
    const day = hit?.date ?? (input.choices.find((c) => c.date >= today) ?? input.choices[0])?.date ?? today;
    preset = presetFor(day, today);
    range = presetRange(preset, today, { from: day, to: day });
  }
  const rev = input.meta.rev ?? 0;
  const meta: ExcuseModalMeta = { teamId: input.meta.teamId, userId: input.meta.userId, preset, from: range.from, to: range.to, rev };

  const base = {
    type: 'modal',
    callback_id: EXCUSE_CALLBACK,
    private_metadata: JSON.stringify(meta),
    title: plain(ex.title),
    close: plain(t.office.editor.copyCancel),
  };
  if (input.choices.length === 0) {
    return { ...base, blocks: [{ type: 'section', text: { type: 'mrkdwn', text: ex.none } }] };
  }

  const labels: Record<ExcusePreset, string> = { today: ex.today, tomorrow: ex.tomorrow, week: ex.week, custom: ex.pickDates };
  const presetOptions = PRESETS.map((p) => option(labels[p], p));
  const blocks: SlackBlock[] = [
    { type: 'section', text: { type: 'mrkdwn', text: `*${ex.when}*` } },
    {
      type: 'actions',
      block_id: 'when',
      elements: [{ type: 'radio_buttons', action_id: EXCUSE_WHEN, options: presetOptions, initial_option: presetOptions[PRESETS.indexOf(preset)] }],
    },
  ];
  if (preset === 'custom') {
    blocks.push(
      {
        type: 'actions',
        block_id: `dates_${rev}`,
        elements: [
          { type: 'datepicker', action_id: EXCUSE_FROM, initial_date: range.from, placeholder: plain(ex.from) },
          { type: 'datepicker', action_id: EXCUSE_TO, initial_date: range.to, placeholder: plain(ex.to) },
        ],
      },
      { type: 'context', elements: [{ type: 'mrkdwn', text: `${ex.from} → ${ex.to} · ${ex.window}` }] }
    );
  }

  // The hours in range, one checkbox group per day (Slack allows 10 options a group).
  const visible = inDateRange(input.choices, range.from, range.to);
  // Opened from one hour: only that one is ticked. Otherwise every hour in range.
  const picked = new Set(hit && input.meta.rev == null ? [targetKey(hit)] : visible.map(targetKey));
  const days: { date: string; items: BlockDay[] }[] = [];
  for (const c of visible) {
    const last = days[days.length - 1];
    if (last && last.date === c.date) last.items.push(c);
    else days.push({ date: c.date, items: [c] });
  }
  if (days.length === 0) {
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: ex.noneInRange } });
  }
  for (const d of days.slice(0, 20)) {
    const options = d.items.slice(0, 10).map((c) => {
      // What the hour is doing, not "mazeretli": the current excuse is said beside it.
      const status = c.base === 'upcoming' ? '' : ` · ${t.office.status[c.base]}`;
      const current = c.excuse ? ` · ${ex.had(c.excuse.reason)}` : '';
      return option(`${formatRange(c)}${status}${current}`, targetKey(c));
    });
    const initial = options.filter((o) => picked.has(o.value));
    blocks.push({
      type: 'input',
      block_id: `day_${d.date}_${rev}`,
      optional: true,
      label: plain(dayLabel(d.date, today)),
      element: { type: 'checkboxes', action_id: 'pick', options, ...(initial.length ? { initial_options: initial } : {}) },
    });
  }

  const quickOptions = ex.quick.map((q) => option(q, q));
  const quickInitial = quickOptions.find((o) => o.value === input.quick);
  blocks.push(
    {
      type: 'input',
      block_id: 'quick',
      optional: true,
      label: plain(ex.why),
      element: { type: 'radio_buttons', action_id: 'quick', options: quickOptions, ...(quickInitial ? { initial_option: quickInitial } : {}) },
    },
    {
      type: 'input',
      block_id: 'reason',
      optional: true,
      label: plain('Ya da kendin yaz'),
      element: {
        type: 'plain_text_input',
        action_id: 'reason',
        multiline: true,
        max_length: MAX_REASON,
        placeholder: plain(ex.placeholder),
        ...(input.reason ? { initial_value: input.reason.slice(0, MAX_REASON) } : {}),
      },
    }
  );
  if (input.hasChannel) {
    const yes = option('Ekip kanalına da yaz', 'yes');
    blocks.push({
      type: 'input',
      block_id: 'notify',
      optional: true,
      label: plain('Kanal'),
      element: { type: 'checkboxes', action_id: 'notify', options: [yes], ...(input.notify === false ? {} : { initial_options: [yes] }) },
    });
  }
  return { ...base, submit: plain(ex.send), blocks };
}

type ViewState = Record<string, Record<string, { selected_options?: { value: string }[]; selected_option?: { value: string } | null; value?: string | null; selected_date?: string | null }>>;

function readMeta(raw: string | undefined): ExcuseModalMeta | null {
  try {
    const m = JSON.parse(raw ?? '');
    if (typeof m?.teamId !== 'string' || typeof m?.userId !== 'string') return null;
    const meta: ExcuseModalMeta = { teamId: m.teamId, userId: m.userId };
    if (PRESETS.includes(m.preset)) meta.preset = m.preset;
    if (isDateString(m.from)) meta.from = m.from;
    if (isDateString(m.to)) meta.to = m.to;
    if (Number.isInteger(m.rev)) meta.rev = m.rev;
    return meta;
  } catch {
    return null;
  }
}

export function readExcuseView(view: { private_metadata?: string; state?: { values?: ViewState } }): {
  meta: ExcuseModalMeta | null;
  targets: ExcuseTarget[];
  reason: string;
  text: string;
  quick: string | null;
  notify: boolean;
  firstDayBlock: string | null;
} {
  const meta = readMeta(view.private_metadata);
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
  const text = values.reason?.reason?.value ?? '';
  const quick = values.quick?.quick?.selected_option?.value ?? null;
  return {
    meta,
    targets,
    // Your own words win over a quick reason.
    reason: text.trim() || quick || '',
    text,
    quick,
    notify: (values.notify?.notify?.selected_options?.length ?? 0) > 0,
    firstDayBlock,
  };
}

// A change of range inside the open modal: redraw it for the new dates,
// keeping what was already written.
export async function refreshExcuseView(
  payload: {
    user?: { id?: string; team_id?: string };
    team?: { id?: string };
    actions?: { action_id?: string; selected_option?: { value?: string } | null; selected_date?: string | null }[];
    view?: { id?: string; hash?: string; private_metadata?: string; state?: { values?: ViewState } };
  },
  now = new Date()
): Promise<string | null> {
  const read = readExcuseView(payload.view ?? {});
  const userId = payload.user?.id;
  const teamId = payload.team?.id ?? payload.user?.team_id;
  const viewId = payload.view?.id;
  if (!read.meta || read.meta.userId !== userId || read.meta.teamId !== teamId || !viewId) return 'not_yours';
  const action = payload.actions?.find((a) => EXCUSE_RANGE_ACTIONS.includes(a.action_id ?? ''));
  if (!action) return null;

  const today = dateStringInZone(now);
  let preset: ExcusePreset = read.meta.preset ?? 'today';
  let from = read.meta.from ?? today;
  let to = read.meta.to ?? from;
  if (action.action_id === EXCUSE_WHEN) {
    const p = action.selected_option?.value as ExcusePreset | undefined;
    if (!p || !PRESETS.includes(p)) return null;
    preset = p;
    // "Tarih seç" starts from the range already shown.
  } else {
    const date = action.selected_date ?? '';
    if (!isDateString(date)) return null;
    preset = 'custom';
    if (action.action_id === EXCUSE_FROM) {
      from = date;
      if (to < date) to = date;
    } else {
      to = date;
      if (from > date) from = date;
    }
  }
  const range = presetRange(preset, today, { from, to });

  const [api, ws, choices] = await Promise.all([
    slackApiFor(read.meta.teamId),
    prisma.workspace.findUnique({ where: { id: read.meta.teamId }, select: { excuseChannelId: true } }),
    getExcuseChoices(read.meta.teamId, read.meta.userId, now),
  ]);
  if (!api) return 'not_connected';
  const view = excuseModal({
    choices,
    today,
    meta: { ...read.meta, preset, from: range.from, to: range.to, rev: (read.meta.rev ?? 0) + 1 },
    reason: read.text,
    quick: read.quick,
    notify: read.notify,
    hasChannel: Boolean(ws?.excuseChannelId),
  });
  const res = await api.updateView(viewId, payload.view?.hash, view);
  return res.ok ? null : res.error ?? 'unknown';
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

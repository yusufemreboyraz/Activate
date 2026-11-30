// Office hours: a weekly plan per person, judged against Slack activity.
// Pure and client-safe; the database side is lib/officeHoursData.ts.
//
// Nothing here is stored as "done" or "missed": the status of every block is
// worked out from the activity sessions each time a page is drawn, so it can
// never disagree with the timeline next to it.
import { addDays } from '@/lib/time';

const MIN = 60_000;

// A block counts as done when at least this share of it was active.
export const DONE_RATIO = 0.9;
// Less active time than this inside a block counts as not done at all.
export const MIN_ACTIVE_MS = 5 * MIN;
// Plans are entered in quarter hours.
export const STEP_MIN = 15;
export const MAX_REASON = 280;
export const DAY_MIN = 24 * 60;

export type BlockStatus = 'upcoming' | 'live' | 'done' | 'partial' | 'missed' | 'excused';

// 1 = Monday ... 7 = Sunday (ISO weekday).
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export interface TimeRange {
  startMin: number;
  endMin: number;
}

export interface PlanBlock extends TimeRange {
  weekday: number;
  validFrom: string;
  validTo: string | null;
}

export interface WeeklyBlock extends TimeRange {
  weekday: number;
}

export interface ExcuseView {
  id: string;
  groupId: string;
  date: string;
  startMin: number;
  endMin: number;
  reason: string;
  createdBy: string;
}

// What a block is without its excuse: what the list prints next to the excuse text.
export type BaseStatus = Exclude<BlockStatus, 'excused'>;

export interface BlockDay extends TimeRange {
  date: string;
  status: BlockStatus;
  // The status the block would have with no excuse. Equal to `status` unless excused.
  base: BaseStatus;
  coveredMs: number;
  // Share of the block that was active, 0..1 (of the part already passed while live).
  ratio: number;
  // The block's end has passed.
  over: boolean;
  excuse: ExcuseView | null;
}

export interface DayOfficeHours {
  blocks: BlockDay[];
  offPlanMs: number;
}

export function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return (js === 0 ? 7 : js) as Weekday;
}

// The blocks of the plan in force on `date`, earliest first.
export function planForDate(plan: PlanBlock[], date: string): TimeRange[] {
  const day = weekdayOf(date);
  return plan
    .filter((b) => b.weekday === day && b.validFrom <= date && (b.validTo === null || b.validTo >= date))
    .map((b) => ({ startMin: b.startMin, endMin: b.endMin }))
    .sort((a, b) => a.startMin - b.startMin);
}

// The plan in force on `date` for every weekday (what the edit form shows).
export function weeklyPlanOn(plan: PlanBlock[], date: string): WeeklyBlock[] {
  return plan
    .filter((b) => b.validFrom <= date && (b.validTo === null || b.validTo >= date))
    .map((b) => ({ weekday: b.weekday, startMin: b.startMin, endMin: b.endMin }))
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
}

const overlap = (a: TimeRange, b: TimeRange) => Math.max(0, Math.min(a.endMin, b.endMin) - Math.max(a.startMin, b.startMin));

// Active minutes (as ms) inside a range. `sessions` are one person's stretches
// for the day, in minutes from local midnight, already clipped to now.
export function coveredMs(sessions: TimeRange[], range: TimeRange): number {
  return sessions.reduce((sum, s) => sum + overlap(s, range), 0) * MIN;
}

// Where the day stands relative to now: a number (minutes since midnight) for
// today, Infinity for a day that is over, -Infinity for one still to come.
export type DayClock = number;

export function dayClock(date: string, today: string, nowMin: number): DayClock {
  if (date < today) return Infinity;
  if (date > today) return -Infinity;
  return nowMin;
}

export function judgeBlock(
  block: TimeRange,
  sessions: TimeRange[],
  clock: DayClock,
  excuse: ExcuseView | null
): Omit<BlockDay, 'date'> {
  const covered = coveredMs(sessions, block);
  const lengthMs = (block.endMin - block.startMin) * MIN;
  const base = { startMin: block.startMin, endMin: block.endMin, coveredMs: covered, excuse, over: clock >= block.endMin };

  if (clock <= block.startMin) {
    return { ...base, ratio: 0, base: 'upcoming', status: excuse ? 'excused' : 'upcoming' };
  }
  if (clock < block.endMin) {
    const passedMs = (clock - block.startMin) * MIN;
    return { ...base, ratio: passedMs > 0 ? Math.min(1, covered / passedMs) : 0, base: 'live', status: excuse ? 'excused' : 'live' };
  }
  const ratio = lengthMs > 0 ? covered / lengthMs : 0;
  if (ratio >= DONE_RATIO) return { ...base, ratio, base: 'done', status: 'done' };
  const plain: BaseStatus = covered >= MIN_ACTIVE_MS ? 'partial' : 'missed';
  return { ...base, ratio, base: plain, status: excuse ? 'excused' : plain };
}

// Active time outside every block of the day.
export function offPlanMs(sessions: TimeRange[], blocks: TimeRange[]): number {
  const total = sessions.reduce((sum, s) => sum + Math.max(0, s.endMin - s.startMin), 0) * MIN;
  const inside = blocks.reduce((sum, b) => sum + coveredMs(sessions, b), 0);
  return Math.max(0, total - inside);
}

export function excuseFor(excuses: ExcuseView[], date: string, block: TimeRange): ExcuseView | null {
  return excuses.find((e) => e.date === date && overlap(e, block) > 0) ?? null;
}

// Everything the pages show for one person on one day.
export function officeDay(
  plan: PlanBlock[],
  excuses: ExcuseView[],
  sessions: TimeRange[],
  date: string,
  today: string,
  nowMin: number
): DayOfficeHours {
  const ranges = planForDate(plan, date);
  const clock = dayClock(date, today, nowMin);
  const blocks = ranges.map((r) => ({ date, ...judgeBlock(r, sessions, clock, excuseFor(excuses, date, r)) }));
  return { blocks, offPlanMs: offPlanMs(sessions, ranges) };
}

export interface OfficeSummary {
  planned: number;
  over: number; // blocks whose end has passed: the ones that can be judged
  done: number;
  partial: number;
  missed: number;
  excused: number;
  live: number;
  upcoming: number;
  // Over blocks that are over: active share of planned time, 0..1 (null when none are over).
  fill: number | null;
}

export function summarize(blocks: BlockDay[]): OfficeSummary {
  const out: OfficeSummary = { planned: blocks.length, over: 0, done: 0, partial: 0, missed: 0, excused: 0, live: 0, upcoming: 0, fill: null };
  let plannedMs = 0;
  let activeMs = 0;
  for (const b of blocks) {
    out[b.status] += 1;
    if (!b.over) continue;
    out.over += 1;
    const lengthMs = (b.endMin - b.startMin) * MIN;
    plannedMs += lengthMs;
    activeMs += Math.min(b.coveredMs, lengthMs);
  }
  out.fill = plannedMs > 0 ? activeMs / plannedMs : null;
  return out;
}

// ---- Editing -------------------------------------------------------------

export type PlanError = 'step' | 'range' | 'overlap' | 'weekday';

// Checks a whole weekly plan as entered; returns it sorted, or the first problem.
export function validatePlan(blocks: WeeklyBlock[]): { ok: true; blocks: WeeklyBlock[] } | { ok: false; error: PlanError; weekday: number } {
  const sorted = [...blocks].sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i]!;
    if (!Number.isInteger(b.weekday) || b.weekday < 1 || b.weekday > 7) return { ok: false, error: 'weekday', weekday: b.weekday };
    if (b.startMin % STEP_MIN !== 0 || b.endMin % STEP_MIN !== 0) return { ok: false, error: 'step', weekday: b.weekday };
    if (b.startMin < 0 || b.endMin > DAY_MIN || b.startMin >= b.endMin) return { ok: false, error: 'range', weekday: b.weekday };
    const prev = sorted[i - 1];
    if (prev && prev.weekday === b.weekday && prev.endMin > b.startMin) return { ok: false, error: 'overlap', weekday: b.weekday };
  }
  return { ok: true, blocks: sorted };
}

// "14:00" -> 840. Null when it is not a valid HH:mm.
export function parseClock(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h === 24 && min === 0) return DAY_MIN;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

// 840 -> "14:00", 1440 -> "24:00".
export function formatClock(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export const formatRange = (r: TimeRange) => `${formatClock(r.startMin)}–${formatClock(r.endMin)}`;

// The dates an excuse can be written for, relative to today: yesterday (for a
// block just missed) through a week ahead.
export function excuseWindow(today: string): string[] {
  return Array.from({ length: 9 }, (_, i) => addDays(today, i - 1));
}

// ---- Editing helpers the forms share --------------------------------------

// Shortcuts in the editor's "copy to" panel.
export const DAY_GROUPS = {
  weekdays: [1, 2, 3, 4, 5],
  weekend: [6, 7],
  all: [1, 2, 3, 4, 5, 6, 7],
} as const satisfies Record<string, readonly Weekday[]>;
export type DayGroup = keyof typeof DAY_GROUPS;

// A copy of `week` where every day in `to` holds a copy of `from`'s ranges.
// `clone` makes fresh rows (the editor gives each its own key). The source day
// and days outside 1..7 are left alone.
export function copyDay<T>(week: Record<number, T[]>, from: number, to: readonly number[], clone: (row: T) => T): Record<number, T[]> {
  const source = week[from] ?? [];
  const next = { ...week };
  for (const d of to) {
    if (d === from || d < 1 || d > 7) continue;
    next[d] = source.map(clone);
  }
  return next;
}

// The excuse picker's date range, kept inside the window an excuse can be
// written for and in order.
export function clampRange(from: string, to: string, window: readonly string[]): { from: string; to: string } {
  const first = window[0] ?? from;
  const last = window[window.length - 1] ?? to;
  const clamp = (d: string) => (d < first ? first : d > last ? last : d);
  const a = clamp(from);
  const b = clamp(to);
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

// The items whose date falls in [from, to], in their order.
export function inDateRange<T extends { date: string }>(items: readonly T[], from: string, to: string): T[] {
  return items.filter((x) => x.date >= from && x.date <= to);
}

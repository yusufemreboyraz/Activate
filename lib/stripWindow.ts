// Which part of the day a row of day strips shows, and where its hour labels go.
// Pure and client-safe.
//
// A strip of all 24 hours squeezed into a card is unreadable: the night takes
// half of it and nothing can be labelled. Every strip on a page shares one
// window instead, so the cards can still be compared: from the hour before the
// first thing that happened (or was planned) to the hour after the last.
import type { TimeRange } from '@/lib/officeHours';

const DAY = 1440;
const HOUR = 60;
// Never narrower than this, so a quiet morning still reads as part of a day.
export const MIN_SPAN = 8 * HOUR;
// What an empty day shows.
export const DEFAULT_WINDOW: TimeRange = { startMin: 9 * HOUR, endMin: 18 * HOUR };

export function stripWindow(ranges: readonly TimeRange[], nowMin: number | null = null): TimeRange {
  const points: number[] = [];
  for (const r of ranges) points.push(r.startMin, r.endMin);
  if (nowMin != null) points.push(nowMin);
  if (points.length === 0) return DEFAULT_WINDOW;

  let start = Math.max(0, Math.floor(Math.min(...points) / HOUR) * HOUR - HOUR);
  let end = Math.min(DAY, Math.ceil(Math.max(...points) / HOUR) * HOUR + HOUR);
  // Widen around the middle, then push back inside the day.
  const missing = MIN_SPAN - (end - start);
  if (missing > 0) {
    start -= Math.ceil(missing / 2 / HOUR) * HOUR;
    end += Math.floor(missing / 2 / HOUR) * HOUR;
    if (end - start < MIN_SPAN) end = start + MIN_SPAN;
    if (start < 0) {
      end -= start;
      start = 0;
    }
    if (end > DAY) {
      start -= end - DAY;
      end = DAY;
    }
  }
  return { startMin: start, endMin: end };
}

// Hour labels for a window: every 2 hours up to 12 hours wide, else every 3 or 4.
export function hourMarks(window: TimeRange): number[] {
  const span = window.endMin - window.startMin;
  const step = (span <= 12 * HOUR ? 2 : span <= 18 * HOUR ? 3 : 4) * HOUR;
  const marks: number[] = [];
  for (let m = Math.ceil(window.startMin / step) * step; m <= window.endMin; m += step) marks.push(m);
  return marks;
}

// Where a minute of the day falls in the window, 0..100.
export function percentIn(window: TimeRange, min: number): number {
  const span = window.endMin - window.startMin;
  if (span <= 0) return 0;
  return Math.max(0, Math.min(100, ((min - window.startMin) / span) * 100));
}

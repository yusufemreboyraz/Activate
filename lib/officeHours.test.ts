import { describe, expect, it } from 'vitest';
import {
  clampRange,
  copyDay,
  DAY_GROUPS,
  excuseWindow,
  inDateRange,
  judgeBlock,
  officeDay,
  offPlanMs,
  parseClock,
  planForDate,
  summarize,
  validatePlan,
  weekdayOf,
  type ExcuseView,
  type PlanBlock,
} from './officeHours';

const MIN = 60_000;
const h = (hh: number, mm = 0) => hh * 60 + mm;
const block = (startMin: number, endMin: number) => ({ startMin, endMin });

const excuse = (date: string, startMin: number, endMin: number): ExcuseView => ({
  id: 'e1',
  groupId: 'g1',
  date,
  startMin,
  endMin,
  reason: 'sınav',
  createdBy: 'a@example.com',
});

describe('weekdayOf', () => {
  it('numbers Monday 1 to Sunday 7', () => {
    expect(weekdayOf('2026-11-30')).toBe(1); // Monday
    expect(weekdayOf('2026-11-29')).toBe(7); // Sunday
  });
});

describe('judgeBlock', () => {
  const b = block(h(14), h(18)); // four hours

  it('is done at 90% and above', () => {
    const r = judgeBlock(b, [block(h(14), h(17, 36))], Infinity, null); // 3h36m = 90%
    expect(r.status).toBe('done');
    expect(r.ratio).toBeCloseTo(0.9);
  });

  it('is partial below 90% with at least five minutes', () => {
    expect(judgeBlock(b, [block(h(14), h(16))], Infinity, null).status).toBe('partial');
    expect(judgeBlock(b, [block(h(15), h(15, 5))], Infinity, null).status).toBe('partial');
  });

  it('is missed under five minutes', () => {
    expect(judgeBlock(b, [block(h(15), h(15, 4))], Infinity, null).status).toBe('missed');
    expect(judgeBlock(b, [block(h(9), h(12))], Infinity, null).status).toBe('missed');
  });

  it('only counts the part inside the block', () => {
    const r = judgeBlock(b, [block(h(12), h(15))], Infinity, null);
    expect(r.coveredMs).toBe(60 * MIN);
  });

  it('is upcoming before it starts and live while it runs', () => {
    expect(judgeBlock(b, [], h(13), null).status).toBe('upcoming');
    expect(judgeBlock(b, [], -Infinity, null).status).toBe('upcoming');
    const live = judgeBlock(b, [block(h(14), h(15))], h(16), null);
    expect(live.status).toBe('live');
    expect(live.ratio).toBeCloseTo(0.5); // one of the two hours so far
    expect(live.over).toBe(false);
  });

  it('shows an excuse instead of missed or partial, but done stays done', () => {
    const e = excuse('2026-11-30', h(14), h(18));
    expect(judgeBlock(b, [], Infinity, e).status).toBe('excused');
    expect(judgeBlock(b, [block(h(14), h(15))], Infinity, e).status).toBe('excused');
    expect(judgeBlock(b, [block(h(14), h(18))], Infinity, e).status).toBe('done');
    expect(judgeBlock(b, [], -Infinity, e).status).toBe('excused');
  });

  it('keeps the status it would have without the excuse', () => {
    const e = excuse('2026-11-30', h(14), h(18));
    expect(judgeBlock(b, [], -Infinity, e).base).toBe('upcoming');
    expect(judgeBlock(b, [block(h(14), h(15))], h(16), e).base).toBe('live');
    expect(judgeBlock(b, [], Infinity, e).base).toBe('missed');
    expect(judgeBlock(b, [block(h(14), h(15))], Infinity, e).base).toBe('partial');
    expect(judgeBlock(b, [block(h(14), h(18))], Infinity, e).base).toBe('done');
    // Without an excuse the two agree.
    expect(judgeBlock(b, [block(h(14), h(15))], Infinity, null)).toMatchObject({ status: 'partial', base: 'partial' });
  });
});

describe('offPlanMs', () => {
  it('is the active time outside every block', () => {
    const sessions = [block(h(10), h(12)), block(h(13), h(15))];
    expect(offPlanMs(sessions, [block(h(14), h(18))])).toBe(3 * 60 * MIN);
    expect(offPlanMs(sessions, [])).toBe(4 * 60 * MIN);
  });
});

describe('plan history', () => {
  const plan: PlanBlock[] = [
    // Old plan: Mondays 10-12, until Sunday 29 Nov.
    { weekday: 1, startMin: h(10), endMin: h(12), validFrom: '2026-11-01', validTo: '2026-11-29' },
    // New plan from Monday 30 Nov: Mondays 14-18.
    { weekday: 1, startMin: h(14), endMin: h(18), validFrom: '2026-11-30', validTo: null },
  ];

  it('judges each day against the plan in force then', () => {
    expect(planForDate(plan, '2026-11-23')).toEqual([block(h(10), h(12))]);
    expect(planForDate(plan, '2026-11-30')).toEqual([block(h(14), h(18))]);
    expect(planForDate(plan, '2026-12-01')).toEqual([]); // Tuesday
  });

  it('builds a day with statuses and off-plan time', () => {
    const day = officeDay(plan, [], [block(h(10), h(11)), block(h(14), h(18))], '2026-11-30', '2026-12-01', 0);
    expect(day.blocks).toHaveLength(1);
    expect(day.blocks[0]!.status).toBe('done');
    expect(day.offPlanMs).toBe(60 * MIN);
  });
});

describe('summarize', () => {
  it('counts statuses and fills only over blocks that are over', () => {
    const plan: PlanBlock[] = [
      { weekday: 1, startMin: h(10), endMin: h(12), validFrom: '2026-01-01', validTo: null },
      { weekday: 1, startMin: h(14), endMin: h(16), validFrom: '2026-01-01', validTo: null },
      { weekday: 1, startMin: h(20), endMin: h(22), validFrom: '2026-01-01', validTo: null },
    ];
    // Monday 30 Nov at 17:00: 10-12 fully done, 14-16 half done, 20-22 still ahead.
    const day = officeDay(plan, [], [block(h(10), h(12)), block(h(14), h(15))], '2026-11-30', '2026-11-30', h(17));
    const s = summarize(day.blocks);
    expect(s).toMatchObject({ planned: 3, over: 2, done: 1, partial: 1, upcoming: 1 });
    expect(s.fill).toBeCloseTo(0.75);
  });
});

describe('validatePlan', () => {
  it('accepts quarter hours and sorts', () => {
    const r = validatePlan([
      { weekday: 2, startMin: h(9), endMin: h(10) },
      { weekday: 1, startMin: h(14), endMin: h(18) },
    ]);
    expect(r.ok && r.blocks[0]!.weekday).toBe(1);
  });

  it('rejects overlaps, odd minutes and empty ranges', () => {
    expect(validatePlan([{ weekday: 1, startMin: h(9), endMin: h(12) }, { weekday: 1, startMin: h(11), endMin: h(13) }])).toMatchObject({ ok: false, error: 'overlap' });
    expect(validatePlan([{ weekday: 1, startMin: h(9, 10), endMin: h(12) }])).toMatchObject({ ok: false, error: 'step' });
    expect(validatePlan([{ weekday: 1, startMin: h(12), endMin: h(12) }])).toMatchObject({ ok: false, error: 'range' });
    // Touching blocks are fine.
    expect(validatePlan([{ weekday: 1, startMin: h(9), endMin: h(12) }, { weekday: 1, startMin: h(12), endMin: h(13) }]).ok).toBe(true);
  });
});

describe('parseClock', () => {
  it('reads HH:mm', () => {
    expect(parseClock('14:00')).toBe(840);
    expect(parseClock('9:30')).toBe(570);
    expect(parseClock('24:00')).toBe(1440);
    expect(parseClock('25:00')).toBeNull();
    expect(parseClock('abc')).toBeNull();
  });
});

describe('copyDay', () => {
  const week = { 1: ['a', 'b'], 2: [], 3: ['c'], 4: [], 5: [], 6: ['x'], 7: [] } as Record<number, string[]>;
  const clone = (r: string) => `${r}'`;

  it('puts a fresh copy of the source day on every target day', () => {
    const next = copyDay(week, 1, [3, 6, 7], clone);
    expect(next[3]).toEqual(["a'", "b'"]);
    expect(next[6]).toEqual(["a'", "b'"]);
    expect(next[7]).toEqual(["a'", "b'"]);
    expect(next[2]).toEqual([]);
  });

  it('leaves the source day and the original week untouched', () => {
    const next = copyDay(week, 1, [1, 2], clone);
    expect(next[1]).toBe(week[1]);
    expect(week[2]).toEqual([]);
    expect(next[2]).toEqual(["a'", "b'"]);
  });

  it('copies an empty day as an empty day and ignores days outside 1..7', () => {
    const next = copyDay(week, 2, [3, 0, 8], clone);
    expect(next[3]).toEqual([]);
    expect(Object.keys(next).sort()).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  it('has shortcuts for weekdays, the weekend and every day', () => {
    expect(DAY_GROUPS.weekdays).toEqual([1, 2, 3, 4, 5]);
    expect(DAY_GROUPS.weekend).toEqual([6, 7]);
    expect(DAY_GROUPS.all).toHaveLength(7);
  });
});

describe('excuse date range', () => {
  const window = excuseWindow('2026-12-02'); // 1 Dec .. 9 Dec

  it('keeps a range inside the window', () => {
    expect(clampRange('2026-12-03', '2026-12-05', window)).toEqual({ from: '2026-12-03', to: '2026-12-05' });
    expect(clampRange('2026-11-20', '2026-12-30', window)).toEqual({ from: '2026-12-01', to: '2026-12-09' });
  });

  it('swaps a range entered backwards', () => {
    expect(clampRange('2026-12-06', '2026-12-04', window)).toEqual({ from: '2026-12-04', to: '2026-12-06' });
  });

  it('picks the items on the days in range, ends included', () => {
    const items = [{ date: '2026-12-01' }, { date: '2026-12-03' }, { date: '2026-12-03' }, { date: '2026-12-05' }, { date: '2026-12-06' }];
    expect(inDateRange(items, '2026-12-03', '2026-12-05')).toEqual([items[1], items[2], items[3]]);
    expect(inDateRange(items, '2026-12-04', '2026-12-04')).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOW, hourMarks, MIN_SPAN, percentIn, stripWindow } from './stripWindow';

const h = (hh: number, mm = 0) => hh * 60 + mm;
const r = (startMin: number, endMin: number) => ({ startMin, endMin });

describe('stripWindow', () => {
  it('runs from the hour before the first thing to the hour after the last', () => {
    expect(stripWindow([r(h(9, 20), h(11)), r(h(14), h(18))], h(16, 30))).toEqual(r(h(8), h(19)));
  });

  it('includes now even when nothing happened that late', () => {
    expect(stripWindow([r(h(9), h(10))], h(19, 10))).toEqual(r(h(8), h(21)));
  });

  it('is never narrower than eight hours, and stays inside the day', () => {
    const w = stripWindow([r(h(13), h(14))]);
    expect(w.endMin - w.startMin).toBe(MIN_SPAN);
    expect(w.startMin).toBeLessThanOrEqual(h(13));
    expect(w.endMin).toBeGreaterThanOrEqual(h(14));
    expect(stripWindow([r(h(0, 30), h(1))])).toEqual(r(0, MIN_SPAN));
    expect(stripWindow([r(h(23), h(23, 50))])).toEqual(r(24 * 60 - MIN_SPAN, 24 * 60));
  });

  it('shows the whole day when activity spans it, and a working day when there is none', () => {
    expect(stripWindow([r(h(0, 20), h(1)), r(h(22), h(23, 30))])).toEqual(r(0, 24 * 60));
    expect(stripWindow([], null)).toEqual(DEFAULT_WINDOW);
  });
});

describe('hourMarks', () => {
  it('labels every two hours on a working day', () => {
    expect(hourMarks(r(h(8), h(19)))).toEqual([h(8), h(10), h(12), h(14), h(16), h(18)]);
  });

  it('spaces labels out on a wide window', () => {
    expect(hourMarks(r(0, 24 * 60))).toEqual([0, h(4), h(8), h(12), h(16), h(20), h(24)]);
    expect(hourMarks(r(h(6), h(22)))).toEqual([h(6), h(9), h(12), h(15), h(18), h(21)]);
  });
});

describe('percentIn', () => {
  it('places minutes inside the window and clamps the rest', () => {
    expect(percentIn(r(h(8), h(18)), h(13))).toBe(50);
    expect(percentIn(r(h(8), h(18)), h(6))).toBe(0);
    expect(percentIn(r(h(8), h(18)), h(20))).toBe(100);
  });
});

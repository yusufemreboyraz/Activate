import { describe, expect, it } from 'vitest';
import {
  applyView,
  cleanConfig,
  cleanOptions,
  doneProp,
  doneValue,
  nestRows,
  progressOf,
  coerce,
  convertColumn,
  emptyConfig,
  groupForBoard,
  monthGrid,
  parseInline,
  parseMarkdown,
  positionBetween,
  shiftMonth,
  TITLE,
  toggleTask,
  type Property,
  type Row,
} from './tables';

const status: Property = {
  id: 'st',
  name: 'Durum',
  type: 'select',
  position: 1,
  options: [
    { id: 'todo', name: 'Yapılacak', color: 'grey' },
    { id: 'doing', name: 'Yapılıyor', color: 'blue' },
    { id: 'done', name: 'Tamamlandı', color: 'green' },
  ],
};
const owner: Property = { id: 'ow', name: 'Sahip', type: 'person', position: 2, options: [] };
const due: Property = { id: 'du', name: 'Bitiş', type: 'date', position: 3, options: [] };
const note: Property = { id: 'no', name: 'Not', type: 'text', position: 4, options: [] };
const props = [status, owner, due, note];

let n = 0;
const row = (title: string, values: Row['values'] = {}, position = ++n): Row => ({
  id: `r${position}`,
  title,
  values,
  body: '',
  parentId: null,
  position,
  createdBy: 'a@example.com',
  updatedBy: 'a@example.com',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

const ctx = { me: 'U1', today: '2026-12-02', names: { U1: 'Ada', U2: 'Bora' } };

describe('coerce', () => {
  it('keeps valid values and clears empty ones', () => {
    expect(coerce(note, '  merhaba ')).toBe('merhaba');
    expect(coerce(note, '')).toBeNull();
    expect(coerce(status, 'done')).toBe('done');
    expect(coerce(status, 'nope')).toBeUndefined();
    expect(coerce({ type: 'number', options: [] }, '3,5')).toBe(3.5);
    expect(coerce({ type: 'number', options: [] }, 'abc')).toBeUndefined();
    expect(coerce(due, '2026-02-30')).toBeUndefined();
    expect(coerce(due, '2026-02-28')).toBe('2026-02-28');
    expect(coerce({ type: 'checkbox', options: [] }, false)).toBeNull();
    expect(coerce({ type: 'checkbox', options: [] }, true)).toBe(true);
    expect(coerce(owner, ['U1', 'U1', 'U2'])).toEqual(['U1', 'U2']);
    expect(coerce(owner, ['<script>'])).toBeUndefined();
  });

  it('adds a scheme to bare links and refuses spaces', () => {
    expect(coerce({ type: 'url', options: [] }, 'example.com/a')).toBe('https://example.com/a');
    expect(coerce({ type: 'url', options: [] }, 'javascript:alert(1)')).toBe('https://javascript:alert(1)');
    expect(coerce({ type: 'url', options: [] }, 'a b')).toBeUndefined();
  });

  it('refuses text over the limit', () => {
    expect(coerce(note, 'x'.repeat(2001))).toBeUndefined();
  });
});

describe('convertColumn', () => {
  it('turns text into options, one per distinct value', () => {
    const rows = [row('a', { no: 'Acil' }), row('b', { no: 'acil' }), row('c', { no: 'Sonra' }), row('d')];
    const { options, values } = convertColumn(note, 'select', rows);
    expect(options.map((o) => o.name)).toEqual(['Acil', 'Sonra']);
    expect(values.get(rows[0].id)).toBe(options[0].id);
    expect(values.get(rows[1].id)).toBe(options[0].id);
    expect(values.has(rows[3].id)).toBe(false);
  });

  it('splits text on commas for multi-select', () => {
    const rows = [row('a', { no: 'Instagram, X' })];
    const { options, values } = convertColumn(note, 'multi_select', rows);
    expect(options.map((o) => o.name)).toEqual(['Instagram', 'X']);
    expect(values.get(rows[0].id)).toEqual(options.map((o) => o.id));
  });

  it('turns options back into names, and select <-> multi keeps ids', () => {
    const rows = [row('a', { st: 'doing' })];
    expect(convertColumn(status, 'text', rows).values.get(rows[0].id)).toBe('Yapılıyor');
    const multi = convertColumn(status, 'multi_select', rows);
    expect(multi.options).toEqual(status.options);
    expect(multi.values.get(rows[0].id)).toEqual(['doing']);
  });

  it('drops what cannot be converted', () => {
    const rows = [row('a', { no: 'yarın' }), row('b', { no: '2026-12-24' })];
    const { values } = convertColumn(note, 'date', rows);
    expect(values.has(rows[0].id)).toBe(false);
    expect(values.get(rows[1].id)).toBe('2026-12-24');
    expect(convertColumn(owner, 'text', [row('c', { ow: ['U1'] })], ctx.names).values.size).toBe(1);
  });
});

describe('applyView', () => {
  const rows = [
    row('Logo', { st: 'done', ow: ['U1'], du: '2026-11-20' }, 1),
    row('Site', { st: 'doing', ow: ['U2'], du: '2026-12-03' }, 2),
    row('Basın', { st: 'todo', du: '2026-12-20' }, 3),
    row('', { st: 'todo' }, 4),
  ];

  it('filters by option, person, dates and emptiness', () => {
    const pick = (filters: Parameters<typeof applyView>[2]['filters']) => applyView(rows, props, { ...emptyConfig(), filters }, ctx).map((r) => r.position);
    expect(pick([{ prop: 'st', op: 'is', value: ['todo', 'doing'] }])).toEqual([2, 3, 4]);
    expect(pick([{ prop: 'st', op: 'is_not', value: ['done'] }])).toEqual([2, 3, 4]);
    expect(pick([{ prop: 'ow', op: 'me' }])).toEqual([1]);
    expect(pick([{ prop: 'du', op: 'past' }])).toEqual([1]);
    expect(pick([{ prop: 'du', op: 'this_week' }])).toEqual([2]);
    expect(pick([{ prop: 'du', op: 'upcoming' }])).toEqual([2, 3]);
    expect(pick([{ prop: 'du', op: 'empty' }])).toEqual([4]);
    expect(pick([{ prop: TITLE, op: 'contains', value: 'SİT' }])).toEqual([2]);
    expect(pick([{ prop: 'gone', op: 'empty' }])).toEqual([1, 2, 3, 4]);
  });

  it('sorts by option order and puts empty cells last either way', () => {
    const by = (sort: Parameters<typeof applyView>[2]['sort']) => applyView(rows, props, { ...emptyConfig(), sort }, ctx).map((r) => r.position);
    expect(by([{ prop: 'st', dir: 'asc' }])).toEqual([3, 4, 2, 1]);
    expect(by([{ prop: 'du', dir: 'desc' }])).toEqual([3, 2, 1, 4]);
    expect(by([{ prop: 'du', dir: 'asc' }])).toEqual([1, 2, 3, 4]);
    expect(by([{ prop: TITLE, dir: 'asc' }])).toEqual([3, 1, 2, 4]);
  });

  it('searches titles and cell text, including people', () => {
    const found = (search: string) => applyView(rows, props, emptyConfig(), { ...ctx, search }).map((r) => r.position);
    expect(found('bora')).toEqual([2]);
    expect(found('tamam')).toEqual([1]);
  });
});

describe('groupForBoard', () => {
  it('makes one column per option and a last one for no value', () => {
    const rows = [row('a', { st: 'doing' }), row('b'), row('c', { st: 'doing' })];
    const cols = groupForBoard(rows, status);
    expect(cols.map((c) => c.option?.id ?? null)).toEqual(['todo', 'doing', 'done', null]);
    expect(cols[1].rows.map((r) => r.title)).toEqual(['a', 'c']);
    expect(cols[3].rows.map((r) => r.title)).toEqual(['b']);
  });
});

describe('monthGrid', () => {
  it('covers whole weeks from Monday and places dated rows', () => {
    const rows = [row('a', { du: '2026-12-01' }), row('b', { du: '2026-12-31' }), row('c')];
    const { weeks, undated } = monthGrid('2026-12', rows, due);
    expect(weeks[0][0].date).toBe('2026-11-30');
    expect(weeks[0][0].inMonth).toBe(false);
    expect(weeks[0][1].rows.map((r) => r.title)).toEqual(['a']);
    expect(weeks.at(-1)!.at(-1)!.date).toBe('2027-01-03');
    expect(weeks.flat().find((d) => d.date === '2026-12-31')!.rows.map((r) => r.title)).toEqual(['b']);
    expect(undated.map((r) => r.title)).toEqual(['c']);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });

  it('handles a month that starts on Monday', () => {
    expect(monthGrid('2026-06', [], due).weeks[0][0].date).toBe('2026-06-01');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});

describe('positionBetween', () => {
  it('fits between neighbours', () => {
    expect(positionBetween()).toBe(1024);
    expect(positionBetween(10)).toBe(1034);
    expect(positionBetween(null, 10)).toBe(-1014);
    expect(positionBetween(10, 20)).toBe(15);
  });
});

describe('cleanConfig', () => {
  it('drops unknown properties and wrong kinds of grouping', () => {
    const c = cleanConfig(
      {
        sort: [{ prop: 'st', dir: 'desc' }, { prop: 'x', dir: 'asc' }],
        filters: [{ prop: 'ow', op: 'me' }, { prop: 'st', op: 'drop table' }],
        hidden: ['no', 'zz'],
        groupBy: 'du',
        dateProp: 'du',
        widths: { no: 240, st: 5 },
      },
      props
    )!;
    expect(c.sort).toEqual([{ prop: 'st', dir: 'desc' }]);
    expect(c.filters).toEqual([{ prop: 'ow', op: 'me' }]);
    expect(c.hidden).toEqual(['no']);
    expect(c.groupBy).toBeUndefined();
    expect(c.dateProp).toBe('du');
    expect(c.widths).toEqual({ no: 240 });
  });
});

describe('markdown', () => {
  it('parses headings, lists, tasks and inline marks', () => {
    const blocks = parseMarkdown('# Plan\n\n- [ ] taslak\n- [x] **onay**\n1. bir\n\nSon _not_ https://example.com.');
    expect(blocks.map((b) => b.t)).toEqual(['h', 'ul', 'ol', 'p']);
    const ul = blocks[1] as Extract<(typeof blocks)[number], { t: 'ul' }>;
    expect(ul.items.map((i) => i.checked)).toEqual([false, true]);
    expect(ul.items[1].inline).toEqual([{ t: 'b', v: 'onay' }]);
    const p = blocks[3] as Extract<(typeof blocks)[number], { t: 'p' }>;
    expect(p.inline).toEqual([
      { t: 'text', v: 'Son ' },
      { t: 'i', v: 'not' },
      { t: 'text', v: ' ' },
      { t: 'link', v: 'https://example.com', href: 'https://example.com' },
      { t: 'text', v: '.' },
    ]);
  });

  it('never makes a link out of an unsafe scheme', () => {
    expect(parseInline('[tıkla](javascript:alert(1))').every((i) => i.t === 'text')).toBe(true);
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ t: 'text', v: '<img src=x onerror=alert(1)>' }]);
  });

  it('ticks a task line in place', () => {
    expect(toggleTask('a\n- [ ] b\n- [x] c', 1)).toBe('a\n- [x] b\n- [x] c');
    expect(toggleTask('a\n- [ ] b\n- [x] c', 2)).toBe('a\n- [ ] b\n- [ ] c');
    expect(toggleTask('a', 5)).toBe('a');
  });
});

describe('subtasks', () => {
  const st: Property = { ...status, options: status.options.map((o) => (o.id === 'done' ? { ...o, done: true } : o)) };
  const sub = (title: string, parentId: string, values: Row['values'] = {}, position = ++n): Row => ({ ...row(title, values, position), parentId });

  it('keeps the done flag on options and finds the done column', () => {
    expect(cleanOptions([{ id: 'a', name: 'A', color: 'grey', done: true }, { id: 'b', name: 'B', color: 'pink', done: 'yes' }])).toEqual([
      { id: 'a', name: 'A', color: 'grey', done: true },
      { id: 'b', name: 'B', color: 'pink' },
    ]);
    expect(doneProp([owner, status])).toBeNull();
    expect(doneProp([owner, st])?.id).toBe('st');
    expect(doneValue(st, true)).toBe('done');
    expect(doneValue(st, false)).toBe('todo');
  });

  it('counts finished subtasks only when a column says what done is', () => {
    const kids = [sub('a', 'p', { st: 'done' }), sub('b', 'p', { st: 'doing' }), sub('c', 'p')];
    expect(progressOf(kids, st)).toEqual({ done: 1, total: 3, counted: true });
    expect(progressOf(kids, null)).toEqual({ done: 0, total: 3, counted: false });
  });

  it('nests subtasks under shown parents and keeps view order on both levels', () => {
    const p1 = row('P1', {}, 1);
    const p2 = row('P2', {}, 2);
    const a = sub('a', p1.id, {}, 3);
    const b = sub('b', p1.id, {}, 4);
    const all = [p1, p2, a, b];
    const sorted = applyView(all, props, { ...emptyConfig(), sort: [{ prop: TITLE, dir: 'desc' }] }, ctx);
    const nested = nestRows(sorted, all);
    expect(nested.map((x) => x.row.title)).toEqual(['P2', 'P1']);
    expect(nested[1].children.map((c) => c.title)).toEqual(['b', 'a']);
  });

  it('shows a matching subtask on its own when its parent is filtered out', () => {
    const p1 = row('Launch', { st: 'done' }, 1);
    const a = sub('Fix', p1.id, { st: 'todo' }, 2);
    const all = [p1, a];
    const shown = applyView(all, props, { ...emptyConfig(), filters: [{ prop: 'st', op: 'is', value: ['todo'] }] }, ctx);
    const nested = nestRows(shown, all);
    expect(nested).toHaveLength(1);
    expect(nested[0].row.title).toBe('Fix');
    expect(nested[0].orphanOf?.title).toBe('Launch');
  });
});

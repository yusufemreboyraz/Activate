// Team tables: a small stand-in for Notion databases. Pure functions, shared by
// the server (validation) and the browser (views, optimistic edits).
//
// A table has properties (columns) and rows. Every row has a title; the other
// cells live in `row.values`, keyed by property id. A view is a saved way of
// looking at the rows: a grid, a board grouped by a select property, or a
// month calendar placed by a date property.
import { addDays, isDateString, startOfWeek } from '@/lib/time';

export const PROPERTY_TYPES = ['text', 'number', 'select', 'multi_select', 'person', 'date', 'checkbox', 'url'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const LAYOUTS = ['table', 'board', 'calendar'] as const;
export type Layout = (typeof LAYOUTS)[number];

// Option colours; each maps to an Afiş tone in CSS (.chip[data-color]).
export const COLORS = ['grey', 'pink', 'blue', 'orange', 'purple', 'yellow', 'green'] as const;
export type Color = (typeof COLORS)[number];

export const LIMITS = {
  tables: 50,
  properties: 30,
  rows: 5000,
  views: 20,
  options: 100,
  name: 100,
  text: 2000,
  body: 20000,
  description: 500,
} as const;

export interface SelectOption {
  id: string;
  name: string;
  color: Color;
  done?: boolean; // counts as finished (subtask progress, ticking a subtask)
}

export interface Property {
  id: string;
  name: string;
  type: PropertyType;
  options: SelectOption[];
  position: number;
}

// text / url: string · number: number · select: option id · multi_select:
// option ids · person: Slack user ids · date: YYYY-MM-DD · checkbox: boolean.
export type CellValue = string | number | boolean | string[] | null;

export interface Row {
  id: string;
  title: string;
  values: Record<string, CellValue>;
  body: string;
  parentId: string | null; // set on a subtask (one level only)
  position: number;
  createdBy: string; // shown by name (lib/tablesData.ts maps the stored email)
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

// `prop` is a property id, or TITLE for the title.
export const TITLE = 'title';

export const FILTER_OPS = ['contains', 'is', 'is_not', 'me', 'empty', 'not_empty', 'checked', 'unchecked', 'past', 'this_week', 'upcoming'] as const;
export type FilterOp = (typeof FILTER_OPS)[number];

export interface Filter {
  prop: string;
  op: FilterOp;
  value?: string | string[];
}

export interface Sort {
  prop: string;
  dir: 'asc' | 'desc';
}

export interface ViewConfig {
  sort: Sort[];
  filters: Filter[];
  hidden: string[]; // property ids not shown
  groupBy?: string; // board: a select property
  dateProp?: string; // calendar: a date property
  widths: Record<string, number>; // grid column widths in px
}

export interface View {
  id: string;
  name: string;
  layout: Layout;
  config: ViewConfig;
  position: number;
}

export const emptyConfig = (): ViewConfig => ({ sort: [], filters: [], hidden: [], widths: {} });

export function newId(): string {
  return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10);
}

export function isPropertyType(v: unknown): v is PropertyType {
  return typeof v === 'string' && (PROPERTY_TYPES as readonly string[]).includes(v);
}

export function isLayout(v: unknown): v is Layout {
  return typeof v === 'string' && (LAYOUTS as readonly string[]).includes(v);
}

const isColor = (v: unknown): v is Color => typeof v === 'string' && (COLORS as readonly string[]).includes(v);

export const hasOptions = (type: PropertyType) => type === 'select' || type === 'multi_select';

export function cleanName(raw: unknown, max: number = LIMITS.name): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/\s+/g, ' ').trim();
  return name && name.length <= max ? name : null;
}

// Options as sent by a client: names trimmed, ids and colours kept when valid.
export function cleanOptions(raw: unknown): SelectOption[] | null {
  if (!Array.isArray(raw) || raw.length > LIMITS.options) return null;
  const out: SelectOption[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const o = item as Partial<SelectOption>;
    const name = cleanName(o?.name);
    if (!name) return null;
    const id = typeof o.id === 'string' && /^[a-z0-9]{1,24}$/i.test(o.id) ? o.id : newId();
    if (seen.has(id)) return null;
    seen.add(id);
    out.push({ id, name, color: isColor(o.color) ? o.color : 'grey', ...(o.done === true ? { done: true } : {}) });
  }
  return out;
}

export function nextColor(options: SelectOption[]): Color {
  return COLORS[(options.length % (COLORS.length - 1)) + 1];
}

const URL_RE = /^(https?:\/\/|mailto:)/i;

// The stored form of a value typed or picked for a cell, `null` to clear it,
// or `undefined` when it is not valid for the property.
export function coerce(prop: Pick<Property, 'type' | 'options'>, raw: unknown): CellValue | undefined {
  if (raw === null || raw === '' || (Array.isArray(raw) && raw.length === 0)) return null;
  switch (prop.type) {
    case 'text': {
      if (typeof raw !== 'string') return undefined;
      const v = raw.trim();
      return v.length > LIMITS.text ? undefined : v || null;
    }
    case 'url': {
      if (typeof raw !== 'string') return undefined;
      let v = raw.trim();
      if (!v) return null;
      if (!URL_RE.test(v)) v = `https://${v}`;
      return v.length > LIMITS.text || /\s/.test(v) ? undefined : v;
    }
    case 'number': {
      const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim().replace(',', '.')) : NaN;
      return Number.isFinite(n) ? n : undefined;
    }
    case 'select':
      return typeof raw === 'string' && prop.options.some((o) => o.id === raw) ? raw : undefined;
    case 'multi_select': {
      if (!Array.isArray(raw)) return undefined;
      const ids = [...new Set(raw)];
      return ids.every((id) => typeof id === 'string' && prop.options.some((o) => o.id === id)) ? (ids as string[]) : undefined;
    }
    case 'person': {
      if (!Array.isArray(raw) || raw.length > 20) return undefined;
      const ids = [...new Set(raw)];
      return ids.every((id) => typeof id === 'string' && /^[A-Z0-9_]{1,40}$/i.test(id)) ? (ids as string[]) : undefined;
    }
    case 'date':
      return typeof raw === 'string' && isDateString(raw) ? raw : undefined;
    case 'checkbox':
      return typeof raw === 'boolean' ? raw || null : undefined;
  }
}

export function isEmpty(value: CellValue | undefined): boolean {
  return value == null || value === '' || value === false || (Array.isArray(value) && value.length === 0);
}

// Plain text of a cell, for search, sorting and type changes.
export function cellText(prop: Property, value: CellValue | undefined, names: Record<string, string> = {}): string {
  if (isEmpty(value)) return '';
  switch (prop.type) {
    case 'select':
      return prop.options.find((o) => o.id === value)?.name ?? '';
    case 'multi_select':
      return (value as string[]).map((id) => prop.options.find((o) => o.id === id)?.name).filter(Boolean).join(', ');
    case 'person':
      return (value as string[]).map((id) => names[id] ?? '').filter(Boolean).join(', ');
    case 'checkbox':
      return value ? '✓' : '';
    default:
      return String(value);
  }
}

export interface Conversion {
  options: SelectOption[];
  values: Map<string, CellValue>; // row id -> new value (null clears)
}

// Changing a column's type: what its options and every row's cell become.
// Text becomes options (one per distinct value); options become their names.
export function convertColumn(prop: Property, to: PropertyType, rows: Row[], names: Record<string, string> = {}): Conversion {
  const values = new Map<string, CellValue>();
  let options: SelectOption[] = hasOptions(to) ? (hasOptions(prop.type) ? prop.options : []) : [];
  const optionFor = (name: string): string | null => {
    const found = options.find((o) => o.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
    if (found) return found.id;
    if (options.length >= LIMITS.options) return null;
    const o = { id: newId(), name, color: nextColor(options) };
    options = [...options, o];
    return o.id;
  };
  for (const row of rows) {
    const old = row.values[prop.id];
    if (isEmpty(old)) continue;
    let next: CellValue = null;
    if (hasOptions(prop.type) && hasOptions(to)) {
      const ids = Array.isArray(old) ? old : [old as string];
      next = to === 'select' ? ids[0] ?? null : ids;
    } else if (hasOptions(to)) {
      const parts = (to === 'multi_select' ? cellText(prop, old, names).split(',') : [cellText(prop, old, names)])
        .map((s) => cleanName(s))
        .filter((s): s is string => !!s);
      const ids = parts.map(optionFor).filter((id): id is string => !!id);
      next = to === 'select' ? ids[0] ?? null : ids;
    } else if (to === 'person') {
      next = prop.type === 'person' ? old : null;
    } else if (to === 'checkbox') {
      next = prop.type === 'checkbox' ? old : null;
    } else {
      const v = coerce({ type: to, options: [] }, cellText(prop, old, names));
      next = v === undefined ? null : v;
    }
    if (!isEmpty(next)) values.set(row.id, next);
  }
  return { options, values };
}

export interface ViewContext {
  me: string | null; // the viewer's Slack user id in this workspace
  today: string; // YYYY-MM-DD
  search?: string;
  names?: Record<string, string>;
}

function matches(f: Filter, row: Row, props: Map<string, Property>, ctx: ViewContext): boolean {
  if (f.prop === TITLE) {
    const t = row.title.toLocaleLowerCase('tr');
    if (f.op === 'empty') return !t;
    if (f.op === 'not_empty') return !!t;
    return typeof f.value === 'string' ? t.includes(f.value.toLocaleLowerCase('tr')) : true;
  }
  const prop = props.get(f.prop);
  if (!prop) return true; // a deleted property no longer filters
  const v = row.values[prop.id];
  const want = Array.isArray(f.value) ? f.value : f.value ? [f.value] : [];
  switch (f.op) {
    case 'empty':
      return isEmpty(v);
    case 'not_empty':
      return !isEmpty(v);
    case 'checked':
      return v === true;
    case 'unchecked':
      return v !== true;
    case 'contains':
      return want.length === 0 || cellText(prop, v, ctx.names).toLocaleLowerCase('tr').includes(want[0].toLocaleLowerCase('tr'));
    case 'is':
    case 'is_not': {
      if (want.length === 0) return true;
      const have = Array.isArray(v) ? v : isEmpty(v) ? [] : [String(v)];
      const hit = have.some((x) => want.includes(x));
      return f.op === 'is' ? hit : !hit;
    }
    case 'me':
      return !!ctx.me && Array.isArray(v) && v.includes(ctx.me);
    case 'past':
      return typeof v === 'string' && v < ctx.today;
    case 'this_week': {
      const from = startOfWeek(ctx.today);
      return typeof v === 'string' && v >= from && v <= addDays(from, 6);
    }
    case 'upcoming':
      return typeof v === 'string' && v >= ctx.today;
  }
}

function sortKey(prop: Property | null, row: Row, names: Record<string, string>): string | number | null {
  if (!prop) return row.title.trim() ? row.title.toLocaleLowerCase('tr') : null;
  const v = row.values[prop.id];
  if (isEmpty(v)) return null;
  switch (prop.type) {
    case 'number':
      return v as number;
    case 'checkbox':
      return 1;
    case 'select':
    case 'multi_select': {
      const first = Array.isArray(v) ? v[0] : (v as string);
      const i = prop.options.findIndex((o) => o.id === first);
      return i < 0 ? null : i;
    }
    default:
      return cellText(prop, v, names).toLocaleLowerCase('tr');
  }
}

const collator = new Intl.Collator('tr', { numeric: true });

// The rows a view shows, in order. Empty cells sort last either way; rows that
// tie keep their manual order (position).
export function applyView(rows: Row[], properties: Property[], config: ViewConfig, ctx: ViewContext): Row[] {
  const props = new Map(properties.map((p) => [p.id, p]));
  const q = ctx.search?.trim().toLocaleLowerCase('tr');
  const names = ctx.names ?? {};
  let out = rows.filter((r) => config.filters.every((f) => matches(f, r, props, ctx)));
  if (q) {
    out = out.filter(
      (r) =>
        r.title.toLocaleLowerCase('tr').includes(q) ||
        properties.some((p) => cellText(p, r.values[p.id], names).toLocaleLowerCase('tr').includes(q))
    );
  }
  const sorts = config.sort
    .map((s) => ({ dir: s.dir === 'desc' ? -1 : 1, prop: s.prop === TITLE ? null : props.get(s.prop) }))
    .filter((s) => s.prop !== undefined) as { dir: number; prop: Property | null }[];
  return [...out].sort((a, b) => {
    for (const s of sorts) {
      const ka = sortKey(s.prop, a, names);
      const kb = sortKey(s.prop, b, names);
      if (ka === kb) continue;
      if (ka == null) return 1;
      if (kb == null) return -1;
      const c = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : collator.compare(String(ka), String(kb));
      if (c !== 0) return c * s.dir;
    }
    return a.position - b.position;
  });
}

export interface BoardColumn {
  option: SelectOption | null; // null: the "no value" column
  rows: Row[];
}

// Board columns: one per option of `prop`, in option order, then the rows
// with no value. Rows keep the order they come in (already sorted by the view).
export function groupForBoard(rows: Row[], prop: Property): BoardColumn[] {
  const columns: BoardColumn[] = prop.options.map((option) => ({ option, rows: [] }));
  const none: BoardColumn = { option: null, rows: [] };
  for (const row of rows) {
    const v = row.values[prop.id];
    const id = Array.isArray(v) ? v[0] : (v as string | null | undefined);
    (columns.find((c) => c.option!.id === id) ?? none).rows.push(row);
  }
  return [...columns, none];
}

export interface CalendarDay {
  date: string;
  inMonth: boolean;
  rows: Row[];
}

// A month (YYYY-MM) as whole weeks, Monday first, with each dated row on its
// day. Rows without a date in `prop` come back as `undated`.
export function monthGrid(month: string, rows: Row[], prop: Property): { weeks: CalendarDay[][]; undated: Row[] } {
  const first = `${month}-01`;
  const start = startOfWeek(first);
  const byDate = new Map<string, Row[]>();
  const undated: Row[] = [];
  for (const row of rows) {
    const v = row.values[prop.id];
    if (typeof v === 'string' && isDateString(v)) byDate.set(v, [...(byDate.get(v) ?? []), row]);
    else undated.push(row);
  }
  const weeks: CalendarDay[][] = [];
  let day = start;
  do {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: day, inMonth: day.startsWith(month), rows: byDate.get(day) ?? [] });
      day = addDays(day, 1);
    }
    weeks.push(week);
  } while (day.startsWith(month));
  return { weeks, undated };
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

// A position between two neighbours (either may be missing).
export function positionBetween(before?: number | null, after?: number | null): number {
  if (before == null && after == null) return 1024;
  if (before == null) return after! - 1024;
  if (after == null) return before + 1024;
  return (before + after) / 2;
}

// A view config as sent by a client, keeping only what is valid for `props`.
export function cleanConfig(raw: unknown, props: Property[]): ViewConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ViewConfig>;
  const ids = new Set([TITLE, ...props.map((p) => p.id)]);
  const byId = new Map(props.map((p) => [p.id, p]));
  const sort = (Array.isArray(r.sort) ? r.sort : [])
    .filter((s) => s && ids.has(s.prop))
    .slice(0, 5)
    .map((s) => ({ prop: s.prop, dir: s.dir === 'desc' ? 'desc' : 'asc' }) as Sort);
  const filters = (Array.isArray(r.filters) ? r.filters : [])
    .filter((f) => f && ids.has(f.prop) && (FILTER_OPS as readonly string[]).includes(f.op))
    .slice(0, 10)
    .map((f) => {
      const value = Array.isArray(f.value)
        ? f.value.filter((x): x is string => typeof x === 'string').slice(0, 50)
        : typeof f.value === 'string'
          ? f.value.slice(0, 200)
          : undefined;
      return value === undefined ? { prop: f.prop, op: f.op } : { prop: f.prop, op: f.op, value };
    });
  const hidden = (Array.isArray(r.hidden) ? r.hidden : []).filter((id) => byId.has(id));
  const widths: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.widths ?? {})) {
    if (ids.has(k) && typeof v === 'number' && v >= 80 && v <= 800) widths[k] = Math.round(v);
  }
  const out: ViewConfig = { sort, filters, hidden, widths };
  if (r.groupBy && hasOptions(byId.get(r.groupBy)?.type ?? 'text')) out.groupBy = r.groupBy;
  if (r.dateProp && byId.get(r.dateProp)?.type === 'date') out.dateProp = r.dateProp;
  return out;
}

// --- Subtasks ----------------------------------------------------------------

// The column that says whether a row is finished: the first select column
// with an option marked done. Null when no column has one.
export function doneProp(props: Property[]): Property | null {
  return props.find((p) => p.type === 'select' && p.options.some((o) => o.done)) ?? null;
}

export function isDone(row: Row, prop: Property | null): boolean {
  if (!prop) return false;
  const v = row.values[prop.id];
  return typeof v === 'string' && !!prop.options.find((o) => o.id === v)?.done;
}

// The value a subtask's checkbox writes: the first done option when ticked,
// the first option that is not done when unticked (null if there is none).
export function doneValue(prop: Property, done: boolean): string | null {
  return prop.options.find((o) => !!o.done === done)?.id ?? null;
}

export interface Progress {
  done: number;
  total: number;
  counted: boolean; // false when no column says what done is
}

export function progressOf(children: Row[], prop: Property | null): Progress {
  return { done: prop ? children.filter((c) => isDone(c, prop)).length : 0, total: children.length, counted: !!prop };
}

export function childrenOf(rows: Row[], parentId: string): Row[] {
  return rows.filter((r) => r.parentId === parentId).sort((a, b) => a.position - b.position);
}

export interface NestedRow {
  row: Row;
  depth: 0 | 1;
  // A subtask shown on its own because its parent is filtered out of view.
  orphanOf: Row | null;
  // Subtasks of this row that the view shows, in view order.
  children: Row[];
}

// A view's rows (already filtered and sorted) as parents with their subtasks
// under them. A subtask whose parent the view does not show stays at the top
// level with its parent named, so a filter never hides a match.
export function nestRows(shown: Row[], all: Row[]): NestedRow[] {
  const visible = new Set(shown.map((r) => r.id));
  const byId = new Map(all.map((r) => [r.id, r]));
  const kids = new Map<string, Row[]>();
  for (const r of shown) if (r.parentId) kids.set(r.parentId, [...(kids.get(r.parentId) ?? []), r]);
  const out: NestedRow[] = [];
  for (const row of shown) {
    if (row.parentId && visible.has(row.parentId)) continue; // placed under its parent
    out.push({ row, depth: 0, orphanOf: row.parentId ? byId.get(row.parentId) ?? null : null, children: kids.get(row.id) ?? [] });
  }
  return out;
}

// --- Templates -------------------------------------------------------------

export interface TemplateProperty {
  key: string;
  type: PropertyType;
  options?: { name: string; color: Color; done?: boolean }[];
}

export interface TemplateView {
  layout: Layout;
  groupBy?: string; // template property key
  dateProp?: string;
  sort?: { key: string; dir: 'asc' | 'desc' }[];
}

export interface Template {
  key: 'tasks' | 'content' | 'blank';
  icon: string;
  properties: TemplateProperty[];
  views: TemplateView[];
}

// Names come from i18n (tables.templates.<key>), so a template opens in the
// viewer's language.
export const TEMPLATES: Template[] = [
  {
    key: 'tasks',
    icon: '✅',
    properties: [
      { key: 'status', type: 'select', options: [{ name: 'todo', color: 'grey' }, { name: 'doing', color: 'blue' }, { name: 'done', color: 'green', done: true }] },
      { key: 'owner', type: 'person' },
      { key: 'due', type: 'date' },
      { key: 'criteria', type: 'text' },
    ],
    views: [
      { layout: 'table', sort: [{ key: 'due', dir: 'asc' }] },
      { layout: 'board', groupBy: 'status' },
    ],
  },
  {
    key: 'content',
    icon: '🗓️',
    properties: [
      { key: 'status', type: 'select', options: [{ name: 'idea', color: 'grey' }, { name: 'drafting', color: 'yellow' }, { name: 'scheduled', color: 'blue' }, { name: 'published', color: 'green', done: true }] },
      { key: 'channel', type: 'multi_select', options: [{ name: 'Instagram', color: 'pink' }, { name: 'X', color: 'grey' }, { name: 'LinkedIn', color: 'blue' }, { name: 'YouTube', color: 'orange' }] },
      { key: 'publish', type: 'date' },
      { key: 'owner', type: 'person' },
      { key: 'link', type: 'url' },
    ],
    views: [{ layout: 'calendar', dateProp: 'publish' }, { layout: 'board', groupBy: 'status' }, { layout: 'table', sort: [{ key: 'publish', dir: 'asc' }] }],
  },
  { key: 'blank', icon: '📄', properties: [], views: [{ layout: 'table' }] },
];

// --- Markdown --------------------------------------------------------------
// A small subset for row descriptions, parsed to a tree that components render
// as React elements: nothing is ever inserted as HTML.

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b'; v: string }
  | { t: 'i'; v: string }
  | { t: 'code'; v: string }
  | { t: 'link'; v: string; href: string };

export type Block =
  | { t: 'h'; level: 1 | 2 | 3; inline: Inline[] }
  | { t: 'p'; inline: Inline[] }
  | { t: 'quote'; inline: Inline[] }
  | { t: 'hr' }
  | { t: 'ul'; items: { inline: Inline[]; checked?: boolean; line: number }[] }
  | { t: 'ol'; items: { inline: Inline[]; line: number }[] };

const SAFE_HREF = /^(https?:\/\/|mailto:)[^\s]+$/i;

export function safeHref(href: string): string | null {
  return SAFE_HREF.test(href) ? href : null;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|(?<![\w*])\*([^*\s][^*]*)\*(?!\w)|(?<![\w/])_([^_\s][^_]*)_(?!\w)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
  let last = 0;
  for (const m of src.matchAll(re)) {
    if (m.index! > last) out.push({ t: 'text', v: src.slice(last, m.index) });
    if (m[1] !== undefined) {
      const href = safeHref(m[2]);
      out.push(href ? { t: 'link', v: m[1], href } : { t: 'text', v: m[0] });
    } else if (m[3] !== undefined) out.push({ t: 'b', v: m[3] });
    else if (m[4] !== undefined) out.push({ t: 'code', v: m[4] });
    else if (m[5] !== undefined) out.push({ t: 'i', v: m[5] });
    else if (m[6] !== undefined) out.push({ t: 'i', v: m[6] });
    else out.push({ t: 'link', v: m[7], href: m[7] });
    last = m.index! + m[0].length;
  }
  if (last < src.length) out.push({ t: 'text', v: src.slice(last) });
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ t: 'p', inline: parseInline(para.join(' ')) });
    para = [];
  };
  lines.forEach((raw, line) => {
    const l = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!l.trim()) return flush();
    if ((m = l.match(/^(#{1,3})\s+(.*)$/))) {
      flush();
      blocks.push({ t: 'h', level: m[1].length as 1 | 2 | 3, inline: parseInline(m[2]) });
    } else if (/^(-{3,}|\*{3,})$/.test(l.trim())) {
      flush();
      blocks.push({ t: 'hr' });
    } else if ((m = l.match(/^>\s?(.*)$/))) {
      flush();
      blocks.push({ t: 'quote', inline: parseInline(m[1]) });
    } else if ((m = l.match(/^\s*[-*]\s+(?:\[([ xX])\]\s+)?(.*)$/))) {
      flush();
      const item = { inline: parseInline(m[2]), line, ...(m[1] !== undefined ? { checked: m[1] !== ' ' } : {}) };
      const prev = blocks[blocks.length - 1];
      if (prev?.t === 'ul') prev.items.push(item);
      else blocks.push({ t: 'ul', items: [item] });
    } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flush();
      const item = { inline: parseInline(m[1]), line };
      const prev = blocks[blocks.length - 1];
      if (prev?.t === 'ol') prev.items.push(item);
      else blocks.push({ t: 'ol', items: [item] });
    } else para.push(l.trim());
  });
  flush();
  return blocks;
}

// Ticks or unticks the `- [ ]` item on `line` of a description.
export function toggleTask(src: string, line: number): string {
  const lines = src.split('\n');
  const l = lines[line];
  if (l === undefined) return src;
  lines[line] = l.replace(/^(\s*[-*]\s+)\[([ xX])\]/, (_, pre, mark) => `${pre}[${mark === ' ' ? 'x' : ' '}]`);
  return lines.join('\n');
}

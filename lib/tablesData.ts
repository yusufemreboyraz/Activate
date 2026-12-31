// Team tables in the database. Server-only (Prisma). The rules (valid values,
// type changes, views) live in lib/tables.ts.
//
// Every write starts from `access()`: the table (or row, view) must exist, not
// be deleted, and belong to a workspace the viewer can see. Anyone who can see
// a workspace may edit its tables; deleting a whole table is for its creator
// or an app admin.
import { canAccessWorkspace } from '@/lib/access';
import type { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import {
  cleanConfig,
  cleanName,
  cleanOptions,
  coerce,
  convertColumn,
  doneProp,
  doneValue,
  emptyConfig,
  hasOptions,
  isEmpty,
  isLayout,
  isPropertyType,
  LIMITS,
  positionBetween,
  TEMPLATES,
  TITLE,
  type CellValue,
  type Layout,
  type Property,
  type PropertyType,
  type Row,
  type SelectOption,
  type Template,
  type View,
  type ViewConfig,
} from '@/lib/tables';

export interface Editor {
  email: string;
  isAdmin: boolean;
}

export type TableError = 'forbidden' | 'invalid' | 'limit';
export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: TableError };

const fail = (error: TableError) => ({ ok: false, error }) as const;

export interface TableSummary {
  id: string;
  name: string;
  icon: string | null;
  description: string | null;
  rows: number;
  editedAt: string;
  editedBy: string | null; // a name
  createdBy: string; // email, for the delete right
}

export interface Member {
  id: string; // Slack user id
  name: string;
  image: string | null;
}

export interface TableData {
  id: string;
  workspaceId: string;
  name: string;
  icon: string | null;
  description: string | null;
  createdBy: string; // email
  canDelete: boolean;
  properties: Property[];
  rows: Row[];
  views: View[];
}

// --- reading ---------------------------------------------------------------

// People are shown by name, never by email: who created or last edited a row.
async function namesByEmail(workspaceId: string, emails: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(emails)];
  const rows = unique.length
    ? await prisma.userStatus.findMany({
        where: { workspaceId, email: { in: unique } },
        select: { email: true, name: true, realName: true, displayName: true },
      })
    : [];
  const out = new Map(rows.map((r) => [r.email!, r.realName || r.displayName || r.name]));
  for (const e of unique) if (!out.has(e)) out.set(e, e.split('@')[0]);
  return out;
}

const toProperty = (p: { id: string; name: string; type: string; options: Prisma.JsonValue; position: number }): Property => ({
  id: p.id,
  name: p.name,
  type: isPropertyType(p.type) ? p.type : 'text',
  options: (Array.isArray(p.options) ? p.options : []) as unknown as SelectOption[],
  position: p.position,
});

const toRow = (r: {
  id: string;
  title: string;
  values: Prisma.JsonValue;
  body: string;
  parentId: string | null;
  position: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}): Row => ({
  id: r.id,
  title: r.title,
  values: (r.values && typeof r.values === 'object' && !Array.isArray(r.values) ? r.values : {}) as Record<string, CellValue>,
  body: r.body,
  parentId: r.parentId,
  position: r.position,
  createdBy: r.createdBy,
  updatedBy: r.updatedBy,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const ROW_SELECT = {
  id: true,
  title: true,
  values: true,
  body: true,
  parentId: true,
  position: true,
  createdBy: true,
  updatedBy: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function listTables(workspaceId: string): Promise<TableSummary[]> {
  const tables = await prisma.taskTable.findMany({
    where: { workspaceId, deletedAt: null },
    orderBy: { position: 'asc' },
  });
  if (!tables.length) return [];
  const ids = tables.map((t) => t.id);
  const [counts, latest] = await Promise.all([
    prisma.taskRow.groupBy({ by: ['tableId'], where: { tableId: { in: ids }, deletedAt: null }, _count: { _all: true } }),
    prisma.taskRow.findMany({
      where: { tableId: { in: ids } },
      orderBy: { updatedAt: 'desc' },
      distinct: ['tableId'],
      select: { tableId: true, updatedAt: true, updatedBy: true },
    }),
  ]);
  const names = await namesByEmail(workspaceId, [...tables.map((t) => t.createdBy), ...latest.map((l) => l.updatedBy)]);
  return tables.map((t) => {
    const last = latest.find((l) => l.tableId === t.id);
    const rowNewer = last && last.updatedAt > t.updatedAt;
    return {
      id: t.id,
      name: t.name,
      icon: t.icon,
      description: t.description,
      rows: counts.find((c) => c.tableId === t.id)?._count._all ?? 0,
      editedAt: (rowNewer ? last.updatedAt : t.updatedAt).toISOString(),
      editedBy: names.get(rowNewer ? last.updatedBy : t.createdBy) ?? null,
      createdBy: t.createdBy,
    };
  });
}

// A table with everything a page needs, or null when the viewer may not see it.
export async function loadTable(viewer: Editor, id: string): Promise<TableData | null> {
  const t = await prisma.taskTable.findFirst({
    where: { id, deletedAt: null },
    include: {
      properties: { orderBy: { position: 'asc' } },
      rows: { where: { deletedAt: null }, orderBy: { position: 'asc' }, select: ROW_SELECT },
      views: { orderBy: { position: 'asc' } },
    },
  });
  if (!t || !(await canAccessWorkspace(viewer.email, t.workspaceId))) return null;
  const properties = t.properties.map(toProperty);
  const names = await namesByEmail(t.workspaceId, t.rows.flatMap((r) => [r.createdBy, r.updatedBy]));
  return {
    id: t.id,
    workspaceId: t.workspaceId,
    name: t.name,
    icon: t.icon,
    description: t.description,
    createdBy: t.createdBy,
    canDelete: viewer.isAdmin || t.createdBy === viewer.email,
    properties,
    rows: t.rows.map((r) => ({ ...toRow(r), createdBy: names.get(r.createdBy)!, updatedBy: names.get(r.updatedBy)! })),
    views: t.views.map((v) => ({
      id: v.id,
      name: v.name,
      layout: isLayout(v.layout) ? v.layout : 'table',
      config: cleanConfig(v.config, properties) ?? emptyConfig(),
      position: v.position,
    })),
  };
}

// The people a person cell can name: current, non-guest members.
export async function members(workspaceId: string): Promise<Member[]> {
  const rows = await prisma.userStatus.findMany({
    where: { workspaceId, isMember: true, isGuest: false },
    select: { userId: true, name: true, realName: true, displayName: true, imageOriginal: true, avatarFlat: true },
  });
  return rows
    .map((r) => ({
      id: r.userId,
      name: r.realName || r.displayName || r.name,
      image: r.avatarFlat ? null : r.imageOriginal || null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

// --- access ----------------------------------------------------------------

async function tableAccess(viewer: Editor, tableId: string) {
  const t = await prisma.taskTable.findFirst({
    where: { id: tableId, deletedAt: null },
    select: { id: true, workspaceId: true, createdBy: true },
  });
  return t && (await canAccessWorkspace(viewer.email, t.workspaceId)) ? t : null;
}

async function rowAccess(viewer: Editor, rowId: string, deleted = false) {
  const r = await prisma.taskRow.findFirst({
    where: { id: rowId, ...(deleted ? {} : { deletedAt: null }), table: { deletedAt: null } },
    select: { id: true, tableId: true, position: true, table: { select: { workspaceId: true } } },
  });
  return r && (await canAccessWorkspace(viewer.email, r.table.workspaceId)) ? r : null;
}

async function propertiesOf(tableId: string): Promise<Property[]> {
  const rows = await prisma.taskProperty.findMany({ where: { tableId }, orderBy: { position: 'asc' } });
  return rows.map(toProperty);
}

const touchTable = (tableId: string) => prisma.taskTable.update({ where: { id: tableId }, data: { updatedAt: new Date() } });

// --- tables ----------------------------------------------------------------

// Words a template is created with, in the viewer's language (lib/i18n.ts).
export interface TemplateWords {
  name: string;
  properties: Record<string, string>; // template property key -> name
  options: Record<string, string>; // option key -> name
  views: Record<Layout, string>;
}

export async function createTable(viewer: Editor, workspaceId: string, key: Template['key'], words: TemplateWords): Promise<Result<{ id: string }>> {
  if (!(await canAccessWorkspace(viewer.email, workspaceId))) return fail('forbidden');
  const template = TEMPLATES.find((t) => t.key === key);
  if (!template) return fail('invalid');
  const [count, last] = await Promise.all([
    prisma.taskTable.count({ where: { workspaceId, deletedAt: null } }),
    prisma.taskTable.findFirst({ where: { workspaceId }, orderBy: { position: 'desc' }, select: { position: true } }),
  ]);
  if (count >= LIMITS.tables) return fail('limit');

  const id = await prisma.$transaction(async (tx) => {
    const table = await tx.taskTable.create({
      data: {
        workspaceId,
        name: words.name,
        icon: template.icon,
        position: positionBetween(last?.position),
        createdBy: viewer.email,
      },
    });
    const ids: Record<string, string> = {};
    let pos = 0;
    for (const p of template.properties) {
      const options = (p.options ?? []).map((o, i) => ({ id: `${p.key}${i}`, name: words.options[o.name] ?? o.name, color: o.color, ...(o.done ? { done: true } : {}) }));
      const created = await tx.taskProperty.create({
        data: { tableId: table.id, name: words.properties[p.key] ?? p.key, type: p.type, options, position: (pos += 1024) },
      });
      ids[p.key] = created.id;
    }
    let vpos = 0;
    for (const v of template.views) {
      const config: ViewConfig = emptyConfig();
      if (v.groupBy) config.groupBy = ids[v.groupBy];
      if (v.dateProp) config.dateProp = ids[v.dateProp];
      if (v.sort) config.sort = v.sort.map((s) => ({ prop: ids[s.key], dir: s.dir }));
      await tx.taskView.create({
        data: { tableId: table.id, name: words.views[v.layout], layout: v.layout, config: config as unknown as Prisma.InputJsonValue, position: (vpos += 1024) },
      });
    }
    return table.id;
  });
  return { ok: true, id };
}

export async function updateTable(viewer: Editor, tableId: string, patch: { name?: unknown; icon?: unknown; description?: unknown }): Promise<Result> {
  if (!(await tableAccess(viewer, tableId))) return fail('forbidden');
  const data: Prisma.TaskTableUpdateInput = {};
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name) return fail('invalid');
    data.name = name;
  }
  if (patch.icon !== undefined) {
    if (patch.icon !== null && (typeof patch.icon !== 'string' || patch.icon.length > 16 || /[\w<>]/.test(patch.icon))) return fail('invalid');
    data.icon = patch.icon || null;
  }
  if (patch.description !== undefined) {
    if (patch.description !== null && typeof patch.description !== 'string') return fail('invalid');
    const d = (patch.description ?? '').trim();
    if (d.length > LIMITS.description) return fail('invalid');
    data.description = d || null;
  }
  await prisma.taskTable.update({ where: { id: tableId }, data });
  return { ok: true };
}

export async function deleteTable(viewer: Editor, tableId: string): Promise<Result> {
  const t = await tableAccess(viewer, tableId);
  if (!t || !(viewer.isAdmin || t.createdBy === viewer.email)) return fail('forbidden');
  await prisma.taskTable.update({ where: { id: tableId }, data: { deletedAt: new Date() } });
  return { ok: true };
}

// --- properties ------------------------------------------------------------

export async function addProperty(viewer: Editor, tableId: string, input: { name: unknown; type: unknown; after?: unknown }): Promise<Result<{ property: Property }>> {
  if (!(await tableAccess(viewer, tableId))) return fail('forbidden');
  const name = cleanName(input.name);
  if (!name || !isPropertyType(input.type)) return fail('invalid');
  const props = await propertiesOf(tableId);
  if (props.length >= LIMITS.properties) return fail('limit');
  // Placed after `after` (a property id, or "title" for first), else last.
  let position: number;
  if (input.after === TITLE) position = positionBetween(null, props[0]?.position);
  else {
    const i = props.findIndex((p) => p.id === input.after);
    position = i < 0 ? positionBetween(props.at(-1)?.position) : positionBetween(props[i].position, props[i + 1]?.position);
  }
  const created = await prisma.taskProperty.create({ data: { tableId, name, type: input.type, options: [], position } });
  await touchTable(tableId);
  return { ok: true, property: toProperty(created) };
}

const setKey = (rowId: string, key: string, value: CellValue, email: string) =>
  isEmpty(value)
    ? prisma.$executeRaw`UPDATE task_rows SET "values" = "values" - ${key}::text, updated_by = ${email}, updated_at = now() WHERE id = ${rowId}`
    : prisma.$executeRaw`UPDATE task_rows SET "values" = "values" || jsonb_build_object(${key}::text, ${JSON.stringify(value)}::jsonb), updated_by = ${email}, updated_at = now() WHERE id = ${rowId}`;

// Rename, re-order, change options or change type. A type change converts
// every cell (lib/tables.ts convertColumn); removing an option clears it from
// the rows that had it.
export async function updateProperty(
  viewer: Editor,
  propertyId: string,
  patch: { name?: unknown; type?: unknown; options?: unknown; position?: unknown },
  names: Record<string, string> = {}
): Promise<Result<{ property: Property }>> {
  const found = await prisma.taskProperty.findUnique({ where: { id: propertyId } });
  if (!found || !(await tableAccess(viewer, found.tableId))) return fail('forbidden');
  const prop = toProperty(found);
  const next: Property = { ...prop };
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name) return fail('invalid');
    next.name = name;
  }
  if (patch.position !== undefined) {
    if (typeof patch.position !== 'number' || !Number.isFinite(patch.position)) return fail('invalid');
    next.position = patch.position;
  }
  if (patch.options !== undefined) {
    if (!hasOptions(prop.type)) return fail('invalid');
    const options = cleanOptions(patch.options);
    if (!options) return fail('invalid');
    next.options = options;
  }
  const rows = await prisma.taskRow.findMany({ where: { tableId: found.tableId }, select: ROW_SELECT });
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  if (patch.type !== undefined && patch.type !== prop.type) {
    if (!isPropertyType(patch.type)) return fail('invalid');
    const conv = convertColumn(prop, patch.type as PropertyType, rows.map(toRow), names);
    next.type = patch.type;
    next.options = conv.options;
    for (const r of rows) {
      const had = !isEmpty((r.values as Record<string, CellValue>)?.[prop.id]);
      const v = conv.values.get(r.id) ?? null;
      if (had || v !== null) writes.push(setKey(r.id, prop.id, v, viewer.email));
    }
  } else if (patch.options !== undefined) {
    const keep = new Set(next.options.map((o) => o.id));
    for (const r of rows) {
      const v = (r.values as Record<string, CellValue>)?.[prop.id];
      if (prop.type === 'select' && typeof v === 'string' && !keep.has(v)) writes.push(setKey(r.id, prop.id, null, viewer.email));
      if (prop.type === 'multi_select' && Array.isArray(v) && v.some((id) => !keep.has(id))) {
        writes.push(setKey(r.id, prop.id, v.filter((id) => keep.has(id)), viewer.email));
      }
    }
  }
  await prisma.$transaction([
    prisma.taskProperty.update({
      where: { id: propertyId },
      data: { name: next.name, type: next.type, options: next.options as unknown as Prisma.InputJsonValue, position: next.position },
    }),
    ...writes,
    touchTable(found.tableId),
  ]);
  return { ok: true, property: next };
}

export async function deleteProperty(viewer: Editor, propertyId: string): Promise<Result> {
  const found = await prisma.taskProperty.findUnique({ where: { id: propertyId }, select: { tableId: true } });
  if (!found || !(await tableAccess(viewer, found.tableId))) return fail('forbidden');
  await prisma.$transaction([
    prisma.taskProperty.delete({ where: { id: propertyId } }),
    prisma.$executeRaw`UPDATE task_rows SET "values" = "values" - ${propertyId}::text WHERE table_id = ${found.tableId} AND "values" ? ${propertyId}::text`,
    touchTable(found.tableId),
  ]);
  return { ok: true };
}

// --- rows ------------------------------------------------------------------

// Cells sent with a new or moved row, coerced; null when any is invalid.
function cleanValues(props: Property[], raw: unknown): Record<string, CellValue> | null {
  if (raw == null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, CellValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    const prop = props.find((p) => p.id === key);
    if (!prop) return null;
    const v = coerce(prop, value);
    if (v === undefined) return null;
    if (v !== null) out[key] = v;
  }
  return out;
}

export async function createRow(
  viewer: Editor,
  tableId: string,
  input: { title?: unknown; values?: unknown; after?: unknown; parentId?: unknown } = {}
): Promise<Result<{ row: Row }>> {
  const table = await tableAccess(viewer, tableId);
  if (!table) return fail('forbidden');
  let parentId: string | null = null;
  if (input.parentId != null) {
    if (typeof input.parentId !== 'string' || !(await canBeParent(tableId, input.parentId))) return fail('invalid');
    parentId = input.parentId;
  }
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length > LIMITS.text) return fail('invalid');
  const props = await propertiesOf(tableId);
  const values = cleanValues(props, input.values);
  if (!values) return fail('invalid');
  // A subtask starts in the first option that is not done ("To do"), so its
  // status is never blank unless someone clears it.
  const status = parentId ? doneProp(props) : null;
  if (status && values[status.id] === undefined) {
    const todo = doneValue(status, false);
    if (todo) values[status.id] = todo;
  }
  const count = await prisma.taskRow.count({ where: { tableId, deletedAt: null } });
  if (count >= LIMITS.rows) return fail('limit');
  let position: number;
  const after = typeof input.after === 'string' ? await prisma.taskRow.findFirst({ where: { id: input.after, tableId }, select: { position: true } }) : null;
  if (after) {
    const next = await prisma.taskRow.findFirst({
      where: { tableId, deletedAt: null, position: { gt: after.position } },
      orderBy: { position: 'asc' },
      select: { position: true },
    });
    position = positionBetween(after.position, next?.position);
  } else {
    const last = await prisma.taskRow.findFirst({ where: { tableId }, orderBy: { position: 'desc' }, select: { position: true } });
    position = positionBetween(last?.position);
  }
  const row = await prisma.taskRow.create({
    data: { tableId, title, values: values as Prisma.InputJsonValue, parentId, position, createdBy: viewer.email, updatedBy: viewer.email },
    select: ROW_SELECT,
  });
  const me = (await namesByEmail(table.workspaceId, [viewer.email])).get(viewer.email)!;
  return { ok: true, row: { ...toRow(row), createdBy: me, updatedBy: me } };
}

export async function duplicateRow(viewer: Editor, rowId: string): Promise<Result<{ row: Row }>> {
  const r = await rowAccess(viewer, rowId);
  if (!r) return fail('forbidden');
  const src = await prisma.taskRow.findUniqueOrThrow({ where: { id: rowId }, select: ROW_SELECT });
  const created = await createRow(viewer, r.tableId, { title: src.title, values: src.values, after: rowId, parentId: src.parentId });
  if (!created.ok) return created;
  if (src.body) await prisma.taskRow.update({ where: { id: created.row.id }, data: { body: src.body } });
  return { ok: true, row: { ...created.row, body: src.body } };
}

// One cell. Only that key of `values` is written, so people editing other
// cells of the same row at the same time keep their changes.
export async function setCell(viewer: Editor, rowId: string, propertyId: string, raw: unknown): Promise<Result<{ value: CellValue }>> {
  const r = await rowAccess(viewer, rowId);
  if (!r) return fail('forbidden');
  const prop = await prisma.taskProperty.findFirst({ where: { id: propertyId, tableId: r.tableId } });
  if (!prop) return fail('invalid');
  const value = coerce(toProperty(prop), raw);
  if (value === undefined) return fail('invalid');
  await setKey(rowId, propertyId, value, viewer.email);
  return { ok: true, value };
}

export async function setTitle(viewer: Editor, rowId: string, raw: unknown): Promise<Result> {
  if (typeof raw !== 'string' || raw.length > LIMITS.text) return fail('invalid');
  if (!(await rowAccess(viewer, rowId))) return fail('forbidden');
  await prisma.taskRow.update({ where: { id: rowId }, data: { title: raw.trim(), updatedBy: viewer.email } });
  return { ok: true };
}

export async function setBody(viewer: Editor, rowId: string, raw: unknown): Promise<Result> {
  if (typeof raw !== 'string' || raw.length > LIMITS.body) return fail('invalid');
  if (!(await rowAccess(viewer, rowId))) return fail('forbidden');
  await prisma.taskRow.update({ where: { id: rowId }, data: { body: raw.replace(/\s+$/, ''), updatedBy: viewer.email } });
  return { ok: true };
}

// A drag on a board or calendar: a new position and/or new cell values (the
// column's option, the day's date).
export async function moveRow(viewer: Editor, rowId: string, input: { position?: unknown; values?: unknown }): Promise<Result> {
  const r = await rowAccess(viewer, rowId);
  if (!r) return fail('forbidden');
  if (input.position !== undefined && (typeof input.position !== 'number' || !Number.isFinite(input.position))) return fail('invalid');
  const props = await propertiesOf(r.tableId);
  const raw = (input.values ?? {}) as Record<string, unknown>;
  if (typeof raw !== 'object' || Array.isArray(raw)) return fail('invalid');
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const prop = props.find((p) => p.id === key);
    const v = prop ? coerce(prop, value) : undefined;
    if (v === undefined) return fail('invalid');
    writes.push(setKey(rowId, key, v, viewer.email));
  }
  if (typeof input.position === 'number') {
    writes.push(prisma.taskRow.update({ where: { id: rowId }, data: { position: input.position, updatedBy: viewer.email } }));
  }
  await prisma.$transaction(writes);
  return { ok: true };
}

// A row's subtasks go to the bin with it, stamped with the same time, so
// "undo" brings back exactly those (not subtasks deleted earlier on their own).
export async function deleteRow(viewer: Editor, rowId: string): Promise<Result> {
  if (!(await rowAccess(viewer, rowId))) return fail('forbidden');
  const at = new Date();
  await prisma.taskRow.updateMany({
    where: { OR: [{ id: rowId }, { parentId: rowId, deletedAt: null }] },
    data: { deletedAt: at, updatedBy: viewer.email },
  });
  return { ok: true };
}

export async function restoreRow(viewer: Editor, rowId: string): Promise<Result> {
  if (!(await rowAccess(viewer, rowId, true))) return fail('forbidden');
  const row = await prisma.taskRow.findUniqueOrThrow({ where: { id: rowId }, select: { deletedAt: true, parentId: true } });
  if (!row.deletedAt) return { ok: true };
  // A subtask whose parent is still in the bin comes back on its own.
  const parentGone = row.parentId ? !!(await prisma.taskRow.findFirst({ where: { id: row.parentId, deletedAt: { not: null } } })) : false;
  await prisma.taskRow.updateMany({
    where: { OR: [{ id: rowId }, { parentId: rowId, deletedAt: row.deletedAt }] },
    data: { deletedAt: null, updatedBy: viewer.email },
  });
  if (parentGone) await prisma.taskRow.update({ where: { id: rowId }, data: { parentId: null } });
  return { ok: true };
}

// --- subtasks --------------------------------------------------------------

// A row that may take subtasks: in this table, not deleted, not a subtask.
async function canBeParent(tableId: string, parentId: string): Promise<boolean> {
  const p = await prisma.taskRow.findFirst({ where: { id: parentId, tableId, deletedAt: null }, select: { parentId: true } });
  return !!p && p.parentId === null;
}

// Makes a row a subtask of `parentId`, or a top-level row again (null).
// One level only: the new parent must not be a subtask, and a row that has
// subtasks of its own cannot go under another.
export async function setParent(viewer: Editor, rowId: string, parentId: unknown): Promise<Result> {
  const r = await rowAccess(viewer, rowId);
  if (!r) return fail('forbidden');
  if (parentId !== null) {
    if (typeof parentId !== 'string' || parentId === rowId || !(await canBeParent(r.tableId, parentId))) return fail('invalid');
    if (await prisma.taskRow.count({ where: { parentId: rowId, deletedAt: null } })) return fail('invalid');
  }
  await prisma.taskRow.update({ where: { id: rowId }, data: { parentId: parentId as string | null, updatedBy: viewer.email } });
  return { ok: true };
}

// --- search ----------------------------------------------------------------

export interface RowHit {
  id: string;
  title: string;
  tableId: string;
  tableName: string;
  icon: string | null;
}

// Row titles matching `q` in a workspace's tables, for the command palette.
export async function searchRows(viewer: Editor, workspaceId: string, q: string): Promise<RowHit[]> {
  const query = q.trim();
  if (query.length < 2 || query.length > 100 || !(await canAccessWorkspace(viewer.email, workspaceId))) return [];
  const rows = await prisma.taskRow.findMany({
    where: { deletedAt: null, title: { contains: query, mode: 'insensitive' }, table: { workspaceId, deletedAt: null } },
    select: { id: true, title: true, table: { select: { id: true, name: true, icon: true } } },
    orderBy: { updatedAt: 'desc' },
    take: 20,
  });
  return rows.map((r) => ({ id: r.id, title: r.title, tableId: r.table.id, tableName: r.table.name, icon: r.table.icon }));
}

// --- views -----------------------------------------------------------------

// A sensible start for a new view: a board groups by the first select
// property, a calendar places rows by the first date property.
export function defaultConfig(layout: Layout, props: Property[]): ViewConfig {
  const config = emptyConfig();
  if (layout === 'board') config.groupBy = props.find((p) => p.type === 'select')?.id ?? props.find((p) => p.type === 'multi_select')?.id;
  if (layout === 'calendar') config.dateProp = props.find((p) => p.type === 'date')?.id;
  return config;
}

export async function createView(viewer: Editor, tableId: string, input: { name: unknown; layout: unknown; config?: unknown }): Promise<Result<{ view: View }>> {
  if (!(await tableAccess(viewer, tableId))) return fail('forbidden');
  const name = cleanName(input.name);
  if (!name || !isLayout(input.layout)) return fail('invalid');
  const [props, views] = await Promise.all([propertiesOf(tableId), prisma.taskView.findMany({ where: { tableId }, select: { position: true } })]);
  if (views.length >= LIMITS.views) return fail('limit');
  const config = input.config === undefined ? defaultConfig(input.layout, props) : cleanConfig(input.config, props);
  if (!config) return fail('invalid');
  const created = await prisma.taskView.create({
    data: {
      tableId,
      name,
      layout: input.layout,
      config: config as unknown as Prisma.InputJsonValue,
      position: positionBetween(Math.max(0, ...views.map((v) => v.position))),
    },
  });
  return { ok: true, view: { id: created.id, name, layout: input.layout, config, position: created.position } };
}

export async function updateView(viewer: Editor, viewId: string, patch: { name?: unknown; config?: unknown }): Promise<Result<{ config?: ViewConfig }>> {
  const v = await prisma.taskView.findUnique({ where: { id: viewId }, select: { tableId: true } });
  if (!v || !(await tableAccess(viewer, v.tableId))) return fail('forbidden');
  const data: Prisma.TaskViewUpdateInput = {};
  let config: ViewConfig | undefined;
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name) return fail('invalid');
    data.name = name;
  }
  if (patch.config !== undefined) {
    config = cleanConfig(patch.config, await propertiesOf(v.tableId)) ?? undefined;
    if (!config) return fail('invalid');
    data.config = config as unknown as Prisma.InputJsonValue;
  }
  await prisma.taskView.update({ where: { id: viewId }, data });
  return { ok: true, config };
}

// A table always keeps at least one view.
export async function deleteView(viewer: Editor, viewId: string): Promise<Result> {
  const v = await prisma.taskView.findUnique({ where: { id: viewId }, select: { tableId: true } });
  if (!v || !(await tableAccess(viewer, v.tableId))) return fail('forbidden');
  if ((await prisma.taskView.count({ where: { tableId: v.tableId } })) <= 1) return fail('invalid');
  await prisma.taskView.delete({ where: { id: viewId } });
  return { ok: true };
}

import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '@/test/db';
import {
  addProperty,
  createRow,
  createTable,
  createView,
  deleteProperty,
  deleteRow,
  deleteTable,
  deleteView,
  listTables,
  loadTable,
  members,
  moveRow,
  restoreRow,
  setCell,
  updateProperty,
  updateView,
  type TemplateWords,
} from './tablesData';

const WS = 'T_TEST';
const OTHER = 'T_OTHER';
const maya = { email: 'maya@example.com', isAdmin: false };
const leo = { email: 'leo@example.com', isAdmin: false };
const outsider = { email: 'out@example.com', isAdmin: false };
const admin = { email: 'admin@example.com', isAdmin: true };

const words: TemplateWords = {
  name: 'Görevler',
  properties: { status: 'Durum', owner: 'Sahip', due: 'Bitiş tarihi', criteria: 'Tamamlanma kriteri' },
  options: { todo: 'Yapılacak', doing: 'Yapılıyor', done: 'Tamamlandı' },
  views: { table: 'Tablo', board: 'Pano', calendar: 'Takvim' },
};

beforeEach(async () => {
  await resetDatabase();
  await prisma.workspace.createMany({
    data: [
      { id: WS, name: 'Test', botToken: 'enc:v1:x:y:z' },
      { id: OTHER, name: 'Other', botToken: 'enc:v1:x:y:z' },
    ],
  });
  await prisma.userStatus.createMany({
    data: [
      { userId: 'U1', workspaceId: WS, name: 'maya', realName: 'Maya', email: maya.email, updatedAt: new Date() },
      { userId: 'U2', workspaceId: WS, name: 'Leo', email: leo.email, updatedAt: new Date() },
      { userId: 'U3', workspaceId: WS, name: 'Guest', email: 'g@example.com', isGuest: true, updatedAt: new Date() },
      { userId: 'U9', workspaceId: OTHER, name: 'Out', email: outsider.email, updatedAt: new Date() },
      { userId: 'U8', workspaceId: WS, name: 'Admin', email: admin.email, updatedAt: new Date() },
    ],
  });
});

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

async function tasks() {
  const r = await createTable(maya, WS, 'tasks', words);
  if (!r.ok) throw new Error(r.error);
  return (await loadTable(maya, r.id))!;
}

describe('createTable', () => {
  it('builds the tasks template with named columns, options and views', async () => {
    const t = await tasks();
    expect(t.name).toBe('Görevler');
    expect(t.properties.map((p) => [p.name, p.type])).toEqual([
      ['Durum', 'select'],
      ['Sahip', 'person'],
      ['Bitiş tarihi', 'date'],
      ['Tamamlanma kriteri', 'text'],
    ]);
    expect(t.properties[0].options.map((o) => o.name)).toEqual(['Yapılacak', 'Yapılıyor', 'Tamamlandı']);
    expect(t.views.map((v) => v.layout)).toEqual(['table', 'board']);
    expect(t.views[1].config.groupBy).toBe(t.properties[0].id);
    expect(t.views[0].config.sort).toEqual([{ prop: t.properties[2].id, dir: 'asc' }]);
    expect(t.canDelete).toBe(true);
  });

  it('is only for people in the workspace', async () => {
    expect(await createTable(outsider, WS, 'tasks', words)).toEqual({ ok: false, error: 'forbidden' });
    expect(await createTable({ email: 'g@example.com', isAdmin: false }, WS, 'blank', words)).toEqual({ ok: false, error: 'forbidden' });
  });

  it('lists tables with row counts and the latest edit', async () => {
    const t = await tasks();
    await createRow(leo, t.id, { title: 'Logo' });
    await createRow(leo, t.id, { title: 'Site' });
    const [s] = await listTables(WS);
    expect(s).toMatchObject({ id: t.id, rows: 2, editedBy: 'Leo' });
    expect(await listTables(OTHER)).toEqual([]);
  });
});

describe('access', () => {
  it('keeps people of another workspace out of every write', async () => {
    const t = await tasks();
    const r = await createRow(maya, t.id, { title: 'a' });
    if (!r.ok) throw new Error();
    expect(await loadTable(outsider, t.id)).toBeNull();
    expect((await createRow(outsider, t.id)).ok).toBe(false);
    expect((await setCell(outsider, r.row.id, t.properties[0].id, 'status0')).ok).toBe(false);
    expect((await addProperty(outsider, t.id, { name: 'x', type: 'text' })).ok).toBe(false);
    expect((await deleteRow(outsider, r.row.id)).ok).toBe(false);
  });

  it('lets only the creator or an admin delete a table', async () => {
    const t = await tasks();
    expect(await deleteTable(leo, t.id)).toEqual({ ok: false, error: 'forbidden' });
    expect((await loadTable(leo, t.id))!.canDelete).toBe(false);
    expect(await deleteTable(admin, t.id)).toEqual({ ok: true });
    expect(await loadTable(maya, t.id)).toBeNull();
    expect(await listTables(WS)).toEqual([]);
  });
});

describe('rows and cells', () => {
  it('writes cells on their own key, so parallel edits of one row both stay', async () => {
    const t = await tasks();
    const [status, owner, due] = t.properties;
    const r = await createRow(maya, t.id, { title: 'Logo' });
    if (!r.ok) throw new Error();
    await Promise.all([setCell(maya, r.row.id, status.id, 'status1'), setCell(leo, r.row.id, owner.id, ['U1', 'U2']), setCell(leo, r.row.id, due.id, '2026-12-10')]);
    const row = (await loadTable(maya, t.id))!.rows[0];
    expect(row.values).toEqual({ [status.id]: 'status1', [owner.id]: ['U1', 'U2'], [due.id]: '2026-12-10' });
  });

  it('refuses invalid values and clears with null', async () => {
    const t = await tasks();
    const [status, , due] = t.properties;
    const r = await createRow(maya, t.id, { values: { [status.id]: 'status0' } });
    if (!r.ok) throw new Error();
    expect(r.row.values).toEqual({ [status.id]: 'status0' });
    expect(await setCell(maya, r.row.id, status.id, 'nope')).toEqual({ ok: false, error: 'invalid' });
    expect(await setCell(maya, r.row.id, due.id, '31.12.2026')).toEqual({ ok: false, error: 'invalid' });
    await setCell(maya, r.row.id, status.id, null);
    expect((await loadTable(maya, t.id))!.rows[0].values).toEqual({});
    expect((await createRow(maya, t.id, { values: { [status.id]: 'nope' } })).ok).toBe(false);
  });

  it('inserts after a row and moves cards between columns', async () => {
    const t = await tasks();
    const a = await createRow(maya, t.id, { title: 'a' });
    const c = await createRow(maya, t.id, { title: 'c' });
    if (!a.ok || !c.ok) throw new Error();
    await createRow(maya, t.id, { title: 'b', after: a.row.id });
    expect((await loadTable(maya, t.id))!.rows.map((r) => r.title)).toEqual(['a', 'b', 'c']);
    await moveRow(leo, c.row.id, { position: a.row.position - 1, values: { [t.properties[0].id]: 'status2' } });
    const rows = (await loadTable(maya, t.id))!.rows;
    expect(rows.map((r) => r.title)).toEqual(['c', 'a', 'b']);
    expect(rows[0].values[t.properties[0].id]).toBe('status2');
    expect(rows[0].updatedBy).toBe('Leo');
    expect(rows[0].createdBy).toBe('Maya');
  });

  it('deletes softly and restores', async () => {
    const t = await tasks();
    const r = await createRow(maya, t.id, { title: 'a' });
    if (!r.ok) throw new Error();
    await deleteRow(leo, r.row.id);
    expect((await loadTable(maya, t.id))!.rows).toEqual([]);
    expect(await restoreRow(leo, r.row.id)).toEqual({ ok: true });
    expect((await loadTable(maya, t.id))!.rows).toHaveLength(1);
  });
});

describe('properties', () => {
  it('adds a column where asked and removes its values when deleted', async () => {
    const t = await tasks();
    const added = await addProperty(maya, t.id, { name: 'Öncelik', type: 'number', after: t.properties[0].id });
    if (!added.ok) throw new Error();
    const r = await createRow(maya, t.id, { values: { [added.property.id]: 3 } });
    if (!r.ok) throw new Error();
    const order = (await loadTable(maya, t.id))!.properties.map((p) => p.name);
    expect(order.slice(0, 2)).toEqual(['Durum', 'Öncelik']);
    await deleteProperty(maya, added.property.id);
    const after = (await loadTable(maya, t.id))!;
    expect(after.properties).toHaveLength(4);
    expect(after.rows[0].values).toEqual({});
  });

  it('clears a removed option from the rows that had it', async () => {
    const t = await tasks();
    const status = t.properties[0];
    const r = await createRow(maya, t.id, { values: { [status.id]: 'status2' } });
    if (!r.ok) throw new Error();
    const res = await updateProperty(maya, status.id, { options: status.options.slice(0, 2) });
    expect(res.ok).toBe(true);
    expect((await loadTable(maya, t.id))!.rows[0].values).toEqual({});
  });

  it('converts every cell when the type changes', async () => {
    const t = await tasks();
    const criteria = t.properties[3];
    await createRow(maya, t.id, { values: { [criteria.id]: 'Acil' } });
    await createRow(maya, t.id, { values: { [criteria.id]: 'acil' } });
    await createRow(maya, t.id, { values: { [criteria.id]: 'Sonra' } });
    const res = await updateProperty(maya, criteria.id, { type: 'select' });
    if (!res.ok) throw new Error();
    expect(res.property.options.map((o) => o.name)).toEqual(['Acil', 'Sonra']);
    const rows = (await loadTable(maya, t.id))!.rows;
    expect(rows.map((r) => r.values[criteria.id])).toEqual([res.property.options[0].id, res.property.options[0].id, res.property.options[1].id]);
  });

  it('enforces the column limit', async () => {
    const t = await tasks();
    for (let i = 0; i < 26; i++) await addProperty(maya, t.id, { name: `p${i}`, type: 'text' });
    expect(await addProperty(maya, t.id, { name: 'one more', type: 'text' })).toEqual({ ok: false, error: 'limit' });
  });
});

describe('views', () => {
  it('starts a board on the first select and a calendar on the first date', async () => {
    const t = await tasks();
    const board = await createView(maya, t.id, { name: 'Pano 2', layout: 'board' });
    const cal = await createView(maya, t.id, { name: 'Takvim', layout: 'calendar' });
    if (!board.ok || !cal.ok) throw new Error();
    expect(board.view.config.groupBy).toBe(t.properties[0].id);
    expect(cal.view.config.dateProp).toBe(t.properties[2].id);
  });

  it('saves a cleaned config and keeps at least one view', async () => {
    const t = await tasks();
    const [table, board] = t.views;
    const res = await updateView(leo, table.id, { config: { sort: [{ prop: 'nope', dir: 'asc' }], filters: [{ prop: t.properties[1].id, op: 'me' }], hidden: [], widths: {} } });
    expect(res).toEqual({ ok: true, config: { sort: [], filters: [{ prop: t.properties[1].id, op: 'me' }], hidden: [], widths: {} } });
    expect(await deleteView(maya, board.id)).toEqual({ ok: true });
    expect(await deleteView(maya, table.id)).toEqual({ ok: false, error: 'invalid' });
  });
});

describe('members', () => {
  it('lists current non-guest members by name', async () => {
    expect((await members(WS)).map((m) => m.name)).toEqual(['Admin', 'Leo', 'Maya']);
  });
});

'use server';

// Thin server actions for team tables. Each one checks the signed-in viewer
// and hands over to lib/tablesData.ts, which checks access to the table.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getI18n } from '@/lib/locale';
import type { Layout, Template } from '@/lib/tables';
import * as data from '@/lib/tablesData';
import { getViewer } from '@/lib/viewer';

type Fail = { ok: false; error: data.TableError };
const forbidden: Fail = { ok: false, error: 'forbidden' };

async function editor(): Promise<data.Editor | null> {
  const viewer = await getViewer();
  return viewer ? { email: viewer.email, isAdmin: viewer.isAdmin } : null;
}

async function run<T>(fn: (e: data.Editor) => Promise<T>): Promise<T | Fail> {
  const e = await editor();
  return e ? fn(e) : forbidden;
}

// New table from a template, named in the viewer's language; opens it.
export async function createTableAction(workspaceId: string, key: Template['key']) {
  const e = await editor();
  if (!e) return forbidden;
  const { t } = await getI18n();
  const tpl = t.tables.templates[key];
  const r = await data.createTable(e, workspaceId, key, {
    name: tpl.name,
    properties: 'properties' in tpl ? tpl.properties : {},
    options: 'options' in tpl ? tpl.options : {},
    views: t.tables.layouts,
  });
  if (!r.ok) return r;
  revalidatePath('/', 'layout'); // the sidebar lists tables
  redirect(`/tables/${r.id}?w=${encodeURIComponent(workspaceId)}`);
}

export async function reloadTable(tableId: string) {
  const e = await editor();
  return e ? data.loadTable(e, tableId) : null;
}

// Name, icon and deletion show in the sidebar, so these refresh the layout.
export async function updateTableAction(tableId: string, patch: { name?: string; icon?: string | null; description?: string | null }) {
  const r = await run((e) => data.updateTable(e, tableId, patch));
  if (r.ok && (patch.name !== undefined || patch.icon !== undefined)) revalidatePath('/', 'layout');
  return r;
}
export async function deleteTableAction(tableId: string) {
  const r = await run((e) => data.deleteTable(e, tableId));
  if (r.ok) revalidatePath('/', 'layout');
  return r;
}

export const addPropertyAction = async (tableId: string, input: { name: string; type: string; after?: string }) =>
  run((e) => data.addProperty(e, tableId, input));
export const updatePropertyAction = async (
  propertyId: string,
  patch: { name?: string; type?: string; options?: unknown; position?: number },
  names?: Record<string, string>
) => run((e) => data.updateProperty(e, propertyId, patch, names));
export const deletePropertyAction = async (propertyId: string) => run((e) => data.deleteProperty(e, propertyId));

export const createRowAction = async (tableId: string, input: { title?: string; values?: unknown; after?: string; parentId?: string }) =>
  run((e) => data.createRow(e, tableId, input));
export const duplicateRowAction = async (rowId: string) => run((e) => data.duplicateRow(e, rowId));
export const setCellAction = async (rowId: string, propertyId: string, value: unknown) => run((e) => data.setCell(e, rowId, propertyId, value));
export const setTitleAction = async (rowId: string, title: string) => run((e) => data.setTitle(e, rowId, title));
export const setBodyAction = async (rowId: string, body: string) => run((e) => data.setBody(e, rowId, body));
export const moveRowAction = async (rowId: string, input: { position?: number; values?: unknown }) => run((e) => data.moveRow(e, rowId, input));
export const setParentAction = async (rowId: string, parentId: string | null) => run((e) => data.setParent(e, rowId, parentId));
export const deleteRowAction = async (rowId: string) => run((e) => data.deleteRow(e, rowId));
export const restoreRowAction = async (rowId: string) => run((e) => data.restoreRow(e, rowId));

export const createViewAction = async (tableId: string, input: { name: string; layout: Layout; config?: unknown }) =>
  run((e) => data.createView(e, tableId, input));
export const updateViewAction = async (viewId: string, patch: { name?: string; config?: unknown }) => run((e) => data.updateView(e, viewId, patch));
export const deleteViewAction = async (viewId: string) => run((e) => data.deleteView(e, viewId));

export async function searchAction(workspaceId: string, q: string) {
  const e = await editor();
  return e ? data.searchRows(e, workspaceId, q) : [];
}

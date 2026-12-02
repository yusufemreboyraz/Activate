'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addPropertyAction,
  createRowAction,
  createViewAction,
  deletePropertyAction,
  deleteRowAction,
  deleteViewAction,
  duplicateRowAction,
  moveRowAction,
  reloadTable,
  restoreRowAction,
  setBodyAction,
  setCellAction,
  setParentAction,
  setTitleAction,
  updatePropertyAction,
  updateTableAction,
  updateViewAction,
} from '@/app/(app)/tables/actions';
import { formatter, messages, type Formatter, type Locale, type Messages } from '@/lib/i18n';
import { isEmpty, type CellValue, type Layout, type Property, type PropertyType, type Row, type SelectOption, type View, type ViewConfig } from '@/lib/tables';
import type { Member, TableData } from '@/lib/tablesData';

type Failure = { ok: false; error: string };
type Outcome = { ok: true } | Failure;

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

export interface TableOps {
  setCell: (rowId: string, propId: string, value: CellValue) => void;
  setTitle: (rowId: string, title: string) => void;
  setBody: (rowId: string, body: string) => void;
  addRow: (input?: { values?: Record<string, CellValue>; after?: string; title?: string; parentId?: string }) => Promise<Row | null>;
  setParent: (rowId: string, parentId: string | null) => void;
  duplicateRow: (rowId: string) => Promise<void>;
  moveRow: (rowId: string, input: { position?: number; values?: Record<string, CellValue> }) => void;
  deleteRow: (rowId: string) => void;
  addProperty: (type: PropertyType, name: string, after?: string) => Promise<Property | null>;
  updateProperty: (propId: string, patch: { name?: string; type?: PropertyType; options?: SelectOption[]; position?: number }) => Promise<void>;
  deleteProperty: (propId: string) => void;
  updateView: (viewId: string, config: ViewConfig) => void;
  renameView: (viewId: string, name: string) => void;
  createView: (layout: Layout, name: string, config?: ViewConfig) => Promise<View | null>;
  deleteView: (viewId: string) => void;
  updateTable: (patch: { name?: string; icon?: string | null; description?: string | null }) => void;
  reload: () => Promise<void>;
  toast: (text: string, action?: Toast['action']) => void;
}

export interface TableCtx {
  table: TableData;
  members: Member[];
  memberById: Map<string, Member>;
  names: Record<string, string>;
  me: string | null;
  today: string;
  locale: Locale;
  t: Messages['tables'];
  f: Formatter;
  ops: TableOps;
  toasts: Toast[];
  dismissToast: (id: number) => void;
}

const Ctx = createContext<TableCtx | null>(null);

export function useTable(): TableCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTable outside TableProvider');
  return c;
}

const patchRow = (rows: Row[], id: string, fn: (r: Row) => Row) => rows.map((r) => (r.id === id ? fn(r) : r));

// Local copy of the table, changed at once on every edit (the server write
// follows). A failed write shows why and reloads the table from the server.
// Other people's edits arrive when the tab regains focus.
export function TableProvider({
  initial,
  members,
  me,
  today,
  locale,
  children,
}: {
  initial: TableData;
  members: Member[];
  me: string | null;
  today: string;
  locale: Locale;
  children: ReactNode;
}) {
  const [table, setTable] = useState(initial);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pending = useRef(0);
  const t = messages(locale).tables;
  const f = formatter(locale);
  const id = initial.id;

  const toast = useCallback((text: string, action?: Toast['action']) => {
    const next = { id: Date.now() + Math.random(), text, action };
    setToasts((all) => [...all.slice(-2), next]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== next.id)), action ? 6000 : 4000);
  }, []);
  const dismissToast = useCallback((tid: number) => setToasts((all) => all.filter((x) => x.id !== tid)), []);

  const reload = useCallback(async () => {
    const fresh = await reloadTable(id);
    if (fresh) setTable(fresh);
  }, [id]);

  // Runs a server write; on failure says why and reloads.
  const send = useCallback(
    async <R extends Outcome>(write: () => Promise<R>): Promise<Extract<R, { ok: true }> | null> => {
      pending.current++;
      try {
        const r = await write();
        if (!r.ok) {
          toast(t.errors[(r as Failure).error] ?? t.errors.invalid);
          await reload();
          return null;
        }
        return r as Extract<R, { ok: true }>;
      } catch {
        toast(t.errors.network);
        await reload().catch(() => {});
        return null;
      } finally {
        pending.current--;
      }
    },
    [reload, t, toast]
  );

  useEffect(() => {
    const onFocus = () => {
      if (pending.current === 0 && document.visibilityState === 'visible') void reload().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [reload]);

  const ops = useMemo<TableOps>(() => {
    const local = (fn: (t: TableData) => TableData) => setTable(fn);
    return {
      toast,
      reload,
      setCell(rowId, propId, value) {
        local((tb) => ({
          ...tb,
          rows: patchRow(tb.rows, rowId, (r) => {
            const values = { ...r.values };
            if (isEmpty(value)) delete values[propId];
            else values[propId] = value;
            return { ...r, values, updatedAt: new Date().toISOString() };
          }),
        }));
        void send(() => setCellAction(rowId, propId, value));
      },
      setTitle(rowId, title) {
        local((tb) => ({ ...tb, rows: patchRow(tb.rows, rowId, (r) => ({ ...r, title: title.trim() })) }));
        void send(() => setTitleAction(rowId, title));
      },
      setBody(rowId, body) {
        local((tb) => ({ ...tb, rows: patchRow(tb.rows, rowId, (r) => ({ ...r, body })) }));
        void send(() => setBodyAction(rowId, body));
      },
      async addRow(input = {}) {
        const r = await send(() => createRowAction(id, input));
        if (!r) return null;
        local((tb) => {
          const rows = [...tb.rows, r.row].sort((a, b) => a.position - b.position);
          return { ...tb, rows };
        });
        return r.row;
      },
      async duplicateRow(rowId) {
        const r = await send(() => duplicateRowAction(rowId));
        if (r) local((tb) => ({ ...tb, rows: [...tb.rows, r.row].sort((a, b) => a.position - b.position) }));
      },
      moveRow(rowId, input) {
        local((tb) => ({
          ...tb,
          rows: patchRow(tb.rows, rowId, (r) => {
            const values = { ...r.values };
            for (const [k, v] of Object.entries(input.values ?? {})) {
              if (isEmpty(v)) delete values[k];
              else values[k] = v;
            }
            return { ...r, values, position: input.position ?? r.position };
          }).sort((a, b) => a.position - b.position),
        }));
        void send(() => moveRowAction(rowId, input));
      },
      setParent(rowId, parentId) {
        local((tb) => ({ ...tb, rows: patchRow(tb.rows, rowId, (r) => ({ ...r, parentId })) }));
        void send(() => setParentAction(rowId, parentId));
      },
      deleteRow(rowId) {
        // Its subtasks go with it.
        local((tb) => ({ ...tb, rows: tb.rows.filter((r) => r.id !== rowId && r.parentId !== rowId) }));
        void send(() => deleteRowAction(rowId)).then((ok) => {
          if (ok)
            toast(t.row.removed, {
              label: t.row.undo,
              run: () => void send(() => restoreRowAction(rowId)).then(() => reload()),
            });
        });
      },
      async addProperty(type, name, after) {
        const r = await send(() => addPropertyAction(id, { name, type, after }));
        if (!r) return null;
        local((tb) => ({ ...tb, properties: [...tb.properties, r.property].sort((a, b) => a.position - b.position) }));
        return r.property;
      },
      async updateProperty(propId, patch) {
        const typeChange = patch.type !== undefined;
        local((tb) => ({
          ...tb,
          properties: tb.properties
            .map((p) => (p.id === propId ? { ...p, ...patch, options: patch.options ?? p.options } : p))
            .sort((a, b) => a.position - b.position),
        }));
        const names = Object.fromEntries(members.map((m) => [m.id, m.name]));
        const r = await send(() => updatePropertyAction(propId, patch, typeChange ? names : undefined));
        // Converted or cleared cells come from the server.
        if (r && (typeChange || patch.options)) await reload();
      },
      deleteProperty(propId) {
        local((tb) => ({ ...tb, properties: tb.properties.filter((p) => p.id !== propId) }));
        void send(() => deletePropertyAction(propId)).then(() => reload());
      },
      updateView(viewId, config) {
        local((tb) => ({ ...tb, views: tb.views.map((v) => (v.id === viewId ? { ...v, config } : v)) }));
        void send(() => updateViewAction(viewId, { config }));
      },
      renameView(viewId, name) {
        local((tb) => ({ ...tb, views: tb.views.map((v) => (v.id === viewId ? { ...v, name } : v)) }));
        void send(() => updateViewAction(viewId, { name }));
      },
      async createView(layout, name, config) {
        const r = await send(() => createViewAction(id, { layout, name, config }));
        if (!r) return null;
        local((tb) => ({ ...tb, views: [...tb.views, r.view] }));
        return r.view;
      },
      deleteView(viewId) {
        local((tb) => ({ ...tb, views: tb.views.filter((v) => v.id !== viewId) }));
        void send(() => deleteViewAction(viewId));
      },
      updateTable(patch) {
        local((tb) => ({ ...tb, ...patch }));
        void send(() => updateTableAction(id, patch));
      },
    };
  }, [id, members, reload, send, t, toast]);

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const names = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m.name])), [members]);

  const value: TableCtx = { table, members, memberById, names, me, today, locale, t, f, ops, toasts, dismissToast };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

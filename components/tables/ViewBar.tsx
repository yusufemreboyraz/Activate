'use client';

import { useState } from 'react';
import { Avatar } from '@/components/brand/Avatar';
import { LAYOUTS, TITLE, type Filter, type FilterOp, type Layout, type Property, type PropertyType, type View, type ViewConfig } from '@/lib/tables';
import { Tag } from './Cell';
import { LayoutIcon, TypeIcon } from './icons';
import { Popover } from './Popover';
import { useTable } from './TableContext';

const OPS: Record<PropertyType | 'title', FilterOp[]> = {
  title: ['contains', 'empty', 'not_empty'],
  text: ['contains', 'empty', 'not_empty'],
  url: ['contains', 'empty', 'not_empty'],
  number: ['contains', 'empty', 'not_empty'],
  select: ['is', 'is_not', 'empty', 'not_empty'],
  multi_select: ['is', 'is_not', 'empty', 'not_empty'],
  person: ['me', 'is', 'empty', 'not_empty'],
  date: ['this_week', 'upcoming', 'past', 'empty', 'not_empty'],
  checkbox: ['checked', 'unchecked'],
};

type Panel = 'filter' | 'sort' | 'props' | 'views' | 'add';

// View tabs and the tools that shape the current view: filter, sort, which
// columns show, grouping (board) or the date column (calendar), search, new.
export function ViewBar({
  view,
  onSwitch,
  search,
  onSearch,
  onNew,
}: {
  view: View;
  onSwitch: (viewId: string) => void;
  search: string;
  onSearch: (q: string) => void;
  onNew: () => void;
}) {
  const { table, ops, t } = useTable();
  const [panel, setPanel] = useState<{ key: Panel; el: HTMLElement } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const toggle = (key: Panel) => (e: React.MouseEvent<HTMLElement>) => {
    const el = e.currentTarget;
    setPanel((p) => (p?.key === key ? null : { key, el }));
  };
  const close = () => setPanel(null);
  const cfg = view.config;
  const save = (patch: Partial<ViewConfig>) => ops.updateView(view.id, { ...cfg, ...patch });

  const addView = async (layout: Layout) => {
    close();
    const v = await ops.createView(layout, t.layouts[layout]);
    if (v) onSwitch(v.id);
  };

  const groupable = table.properties.filter((p) => p.type === 'select' || p.type === 'multi_select');
  const dated = table.properties.filter((p) => p.type === 'date');

  return (
    <div className="tb-viewbar">
      <div className="tb-views" role="tablist" aria-label={t.view.label}>
        {table.views.map((v) =>
          v.id === view.id && renaming ? (
            <input
              key={v.id}
              className="tb-view-rename"
              autoFocus
              defaultValue={v.name}
              maxLength={100}
              aria-label={t.view.rename}
              onBlur={(e) => {
                const n = e.target.value.trim();
                if (n && n !== v.name) ops.renameView(v.id, n);
                setRenaming(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setRenaming(false);
              }}
            />
          ) : (
            <span key={v.id} className="tb-view" data-on={v.id === view.id || undefined}>
              <button type="button" role="tab" aria-selected={v.id === view.id} className="tb-view-btn" onClick={() => onSwitch(v.id)}>
                <LayoutIcon layout={v.layout} />
                {v.name}
              </button>
              {v.id === view.id && (
                <button type="button" className="tb-view-menu" aria-label={t.view.menu} aria-haspopup="menu" onClick={toggle('views')}>
                  ▾
                </button>
              )}
            </span>
          )
        )}
        <button type="button" className="tb-view-add" aria-label={t.view.add} title={t.view.add} onClick={toggle('add')}>
          +
        </button>
      </div>

      <div className="tb-tools">
        {view.layout === 'board' && groupable.length > 0 && (
          <label className="tb-tool-select">
            <span>{t.toolbar.groupBy}</span>
            <select value={cfg.groupBy ?? ''} onChange={(e) => save({ groupBy: e.target.value || undefined })}>
              {!cfg.groupBy && <option value="">—</option>}
              {groupable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {view.layout === 'calendar' && dated.length > 0 && (
          <label className="tb-tool-select">
            <span>{t.toolbar.dateBy}</span>
            <select value={cfg.dateProp ?? ''} onChange={(e) => save({ dateProp: e.target.value || undefined })}>
              {!cfg.dateProp && <option value="">—</option>}
              {dated.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="tb-tool" data-on={cfg.filters.length > 0 || undefined} aria-haspopup="dialog" onClick={toggle('filter')}>
          {t.toolbar.filter}
          {cfg.filters.length > 0 && <span className="tb-badge num">{cfg.filters.length}</span>}
        </button>
        <button type="button" className="tb-tool" data-on={cfg.sort.length > 0 || undefined} aria-haspopup="dialog" onClick={toggle('sort')}>
          {t.toolbar.sort}
          {cfg.sort.length > 0 && <span className="tb-badge num">{cfg.sort.length}</span>}
        </button>
        <button type="button" className="tb-tool" data-on={cfg.hidden.length > 0 || undefined} aria-haspopup="dialog" onClick={toggle('props')}>
          {t.toolbar.props}
          {cfg.hidden.length > 0 && <span className="tb-badge num">−{cfg.hidden.length}</span>}
        </button>
        <input className="tb-search" type="search" value={search} placeholder={t.toolbar.search} aria-label={t.toolbar.search} onChange={(e) => onSearch(e.target.value)} />
        <button type="button" className="btn btn-pop tb-new" onClick={onNew}>
          + {t.newRow}
        </button>
      </div>

      {panel && (
        <Popover anchor={panel.el} onClose={close} align={panel.key === 'views' || panel.key === 'add' ? 'start' : 'end'} className={`tb-pop-${panel.key}`}>
          {panel.key === 'filter' && <FilterEditor view={view} />}
          {panel.key === 'sort' && <SortEditor view={view} />}
          {panel.key === 'props' && <PropsEditor view={view} />}
          {panel.key === 'add' && (
            <ul className="tb-menu" role="menu">
              {LAYOUTS.map((l) => (
                <li key={l}>
                  <button type="button" role="menuitem" className="tb-menu-item" onClick={() => void addView(l)}>
                    <LayoutIcon layout={l} />
                    {t.layouts[l]}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {panel.key === 'views' && (
            <ul className="tb-menu" role="menu">
              <li>
                <button type="button" role="menuitem" className="tb-menu-item" onClick={() => (close(), setRenaming(true))}>
                  ✎ {t.view.rename}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  role="menuitem"
                  className="tb-menu-item"
                  onClick={async () => {
                    close();
                    const v = await ops.createView(view.layout, t.view.copyOf(view.name).slice(0, 100), view.config);
                    if (v) onSwitch(v.id);
                  }}
                >
                  ⧉ {t.view.duplicate}
                </button>
              </li>
              {table.views.length > 1 && (
                <li>
                  <button
                    type="button"
                    role="menuitem"
                    className="tb-menu-item tb-menu-danger"
                    onClick={() => {
                      close();
                      const next = table.views.find((v) => v.id !== view.id)!;
                      ops.deleteView(view.id);
                      onSwitch(next.id);
                    }}
                  >
                    × {t.view.remove}
                  </button>
                </li>
              )}
            </ul>
          )}
        </Popover>
      )}
    </div>
  );
}

function PropSelect({ value, onChange, props, withTitle = true }: { value: string; onChange: (id: string) => void; props: Property[]; withTitle?: boolean }) {
  const { t } = useTable();
  return (
    <select className="tb-sel" value={value} onChange={(e) => onChange(e.target.value)} aria-label={t.prop.name}>
      {withTitle && <option value={TITLE}>{t.titleCol}</option>}
      {props.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function FilterEditor({ view }: { view: View }) {
  const { table, ops, t } = useTable();
  const filters = view.config.filters;
  const typeOf = (id: string): PropertyType | 'title' => (id === TITLE ? 'title' : table.properties.find((p) => p.id === id)?.type ?? 'text');
  const save = (next: Filter[]) => ops.updateView(view.id, { ...view.config, filters: next });
  const set = (i: number, f: Filter) => save(filters.map((x, j) => (j === i ? f : x)));
  return (
    <div className="tb-editor">
      {filters.length === 0 && <p className="tb-editor-none">{t.filter.none}</p>}
      {filters.map((f, i) => {
        const type = typeOf(f.prop);
        const prop = table.properties.find((p) => p.id === f.prop);
        return (
          <div key={i} className="tb-rule">
            <div className="tb-rule-line">
              <PropSelect value={f.prop} props={table.properties} onChange={(id) => set(i, { prop: id, op: OPS[typeOf(id)][0] })} />
              <select className="tb-sel" value={f.op} aria-label={t.filter.value} onChange={(e) => set(i, { prop: f.prop, op: e.target.value as FilterOp, value: f.value })}>
                {OPS[type].map((op) => (
                  <option key={op} value={op}>
                    {t.filter.ops[op]}
                  </option>
                ))}
              </select>
              <button type="button" className="tb-rule-x" aria-label={t.filter.remove} onClick={() => save(filters.filter((_, j) => j !== i))}>
                ×
              </button>
            </div>
            {f.op === 'contains' && (
              <input
                className="tb-rule-text"
                defaultValue={typeof f.value === 'string' ? f.value : ''}
                placeholder={t.filter.value}
                aria-label={t.filter.value}
                onBlur={(e) => set(i, { ...f, value: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            )}
            {(f.op === 'is' || f.op === 'is_not') && prop && <ValuePicker prop={prop} value={Array.isArray(f.value) ? f.value : []} onChange={(v) => set(i, { ...f, value: v })} />}
          </div>
        );
      })}
      <button type="button" className="tb-menu-item" onClick={() => save([...filters, { prop: TITLE, op: 'contains', value: '' }])}>
        + {t.filter.add}
      </button>
      <p className="tb-editor-note">{t.shared}</p>
    </div>
  );
}

function ValuePicker({ prop, value, onChange }: { prop: Property; value: string[]; onChange: (v: string[]) => void }) {
  const { members, me, t } = useTable();
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  if (prop.type === 'person') {
    return (
      <div className="tb-rule-vals">
        {members.map((m) => (
          <button key={m.id} type="button" className="tb-rule-val" aria-pressed={value.includes(m.id)} onClick={() => toggle(m.id)}>
            <Avatar name={m.name} src={m.image} className="tb-av" />
            {m.name}
            {m.id === me ? ` (${t.pick.you})` : ''}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="tb-rule-vals">
      {prop.options.map((o) => (
        <button key={o.id} type="button" className="tb-rule-val" aria-pressed={value.includes(o.id)} onClick={() => toggle(o.id)}>
          <Tag option={o} />
        </button>
      ))}
    </div>
  );
}

function SortEditor({ view }: { view: View }) {
  const { table, ops, t } = useTable();
  const sort = view.config.sort;
  const save = (next: ViewConfig['sort']) => ops.updateView(view.id, { ...view.config, sort: next });
  const free = [TITLE, ...table.properties.map((p) => p.id)].find((id) => !sort.some((s) => s.prop === id));
  return (
    <div className="tb-editor">
      {sort.length === 0 && <p className="tb-editor-none">{t.sort.none}</p>}
      {sort.map((s, i) => (
        <div key={i} className="tb-rule-line">
          <PropSelect value={s.prop} props={table.properties} onChange={(id) => save(sort.map((x, j) => (j === i ? { ...x, prop: id } : x)))} />
          <select className="tb-sel" value={s.dir} aria-label={t.toolbar.sort} onChange={(e) => save(sort.map((x, j) => (j === i ? { ...x, dir: e.target.value as 'asc' | 'desc' } : x)))}>
            <option value="asc">{t.sort.asc}</option>
            <option value="desc">{t.sort.desc}</option>
          </select>
          <button type="button" className="tb-rule-x" aria-label={t.sort.remove} onClick={() => save(sort.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      {free && sort.length < 5 && (
        <button type="button" className="tb-menu-item" onClick={() => save([...sort, { prop: free, dir: 'asc' }])}>
          + {t.sort.add}
        </button>
      )}
      <p className="tb-editor-note">{t.shared}</p>
    </div>
  );
}

function PropsEditor({ view }: { view: View }) {
  const { table, ops, t } = useTable();
  const hidden = view.config.hidden;
  const toggle = (id: string) =>
    ops.updateView(view.id, { ...view.config, hidden: hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id] });
  return (
    <div className="tb-editor">
      <ul className="tb-menu">
        <li className="tb-menu-item tb-menu-static">
          <TypeIcon type="title" />
          {t.titleCol}
        </li>
        {table.properties.map((p) => (
          <li key={p.id}>
            <label className="tb-menu-item tb-menu-check">
              <input type="checkbox" checked={!hidden.includes(p.id)} onChange={() => toggle(p.id)} />
              <TypeIcon type={p.type} />
              {p.name}
            </label>
          </li>
        ))}
      </ul>
      <p className="tb-editor-note">{t.shared}</p>
    </div>
  );
}

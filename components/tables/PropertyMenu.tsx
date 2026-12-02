'use client';

import { useState } from 'react';
import { COLORS, hasOptions, newId, nextColor, positionBetween, PROPERTY_TYPES, TITLE, type Property, type PropertyType, type View } from '@/lib/tables';
import { useConfirm } from './Confirm';
import { TypeIcon } from './icons';
import { useTable } from './TableContext';

// Picks a column type; used by "+" at the end of the header and by "insert".
export function TypePicker({ onPick }: { onPick: (type: PropertyType) => void }) {
  const { t } = useTable();
  return (
    <ul className="tb-menu" role="menu">
      {PROPERTY_TYPES.map((type) => (
        <li key={type}>
          <button type="button" role="menuitem" className="tb-menu-item" onClick={() => onPick(type)}>
            <TypeIcon type={type} />
            {t.types[type]}
          </button>
        </li>
      ))}
    </ul>
  );
}

// A free name for a new column of `type`: "Metin", "Metin 2", ...
export function freshName(base: string, names: string[]): string {
  const taken = new Set(names.map((n) => n.toLocaleLowerCase('tr')));
  if (!taken.has(base.toLocaleLowerCase('tr'))) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`.toLocaleLowerCase('tr'))) return `${base} ${i}`;
}

// The menu under a column header: name, type, options, sorting and hiding in
// this view, inserting a column beside it, deleting it.
export function PropertyMenu({ prop, view, onClose }: { prop: Property | null; view: View; onClose: () => void }) {
  const { table, ops, t } = useTable();
  const [name, setName] = useState(prop?.name ?? '');
  const [insert, setInsert] = useState<'left' | 'right' | null>(null);
  const [typing, setTyping] = useState(false);
  const { dialog, ask } = useConfirm({ cancel: t.table.cancel, confirm: t.table.confirm });
  const id = prop?.id ?? TITLE;
  const cfg = view.config;

  const sortBy = (dir: 'asc' | 'desc') => {
    ops.updateView(view.id, { ...cfg, sort: [{ prop: id, dir }, ...cfg.sort.filter((s) => s.prop !== id)].slice(0, 5) });
    onClose();
  };

  const saveName = () => {
    const n = name.replace(/\s+/g, ' ').trim();
    if (prop && n && n !== prop.name) void ops.updateProperty(prop.id, { name: n.slice(0, 100) });
  };

  const add = async (type: PropertyType) => {
    const props = table.properties;
    let after: string | undefined;
    if (insert === 'right') after = id;
    else if (prop) {
      const i = props.findIndex((p) => p.id === prop.id);
      after = i === 0 ? TITLE : props[i - 1]?.id;
    }
    onClose();
    await ops.addProperty(type, freshName(t.types[type], props.map((p) => p.name)), after);
  };

  if (insert || typing) {
    return typing && prop ? (
      <div className="tb-menu-wrap">
        <p className="tb-menu-note">{t.prop.typeNote}</p>
        <TypePicker
          onPick={(type) => {
            onClose();
            if (type !== prop.type) void ops.updateProperty(prop.id, { type });
          }}
        />
      </div>
    ) : (
      <TypePicker onPick={(type) => void add(type)} />
    );
  }

  return (
    <div className="tb-menu-wrap">
      {prop && (
        <label className="tb-field">
          <span className="sr-only">{t.prop.name}</span>
          <input
            className="tb-field-in"
            value={name}
            autoFocus
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveName();
                onClose();
              }
            }}
          />
        </label>
      )}
      <ul className="tb-menu" role="menu">
        {prop && (
          <li>
            <button type="button" role="menuitem" className="tb-menu-item" onClick={() => setTyping(true)}>
              <TypeIcon type={prop.type} />
              {t.prop.type}: {t.types[prop.type]}
              <span className="tb-menu-more" aria-hidden="true">›</span>
            </button>
          </li>
        )}
        <li>
          <button type="button" role="menuitem" className="tb-menu-item" onClick={() => sortBy('asc')}>
            ↑ {t.prop.sortAsc}
          </button>
        </li>
        <li>
          <button type="button" role="menuitem" className="tb-menu-item" onClick={() => sortBy('desc')}>
            ↓ {t.prop.sortDesc}
          </button>
        </li>
        {prop && (
          <li>
            <button
              type="button"
              role="menuitem"
              className="tb-menu-item"
              onClick={() => {
                ops.updateView(view.id, { ...cfg, hidden: [...cfg.hidden, prop.id] });
                onClose();
              }}
            >
              ◌ {t.prop.hide}
            </button>
          </li>
        )}
        {prop && (
          <li>
            <button type="button" role="menuitem" className="tb-menu-item" onClick={() => setInsert('left')}>
              ← {t.prop.insertLeft}
            </button>
          </li>
        )}
        <li>
          <button type="button" role="menuitem" className="tb-menu-item" onClick={() => setInsert('right')}>
            → {t.prop.insertRight}
          </button>
        </li>
        {prop && (
          <li>
            <button
              type="button"
              role="menuitem"
              className="tb-menu-item tb-menu-danger"
              onClick={async () => {
                if (await ask(t.prop.removeTitle(prop.name), t.prop.removeBody)) {
                  onClose();
                  ops.deleteProperty(prop.id);
                }
              }}
            >
              × {t.prop.remove}
            </button>
          </li>
        )}
      </ul>
      {prop && hasOptions(prop.type) && <OptionsEditor prop={prop} />}
      {dialog}
    </div>
  );
}

// Rename, recolour, reorder, delete and add the options of a select column.
function OptionsEditor({ prop }: { prop: Property }) {
  const { ops, t } = useTable();
  const [options, setOptions] = useState(prop.options);
  const save = (next = options) => {
    if (JSON.stringify(next) !== JSON.stringify(prop.options)) void ops.updateProperty(prop.id, { options: next });
  };
  const move = (i: number, by: number) => {
    const next = [...options];
    const [o] = next.splice(i, 1);
    next.splice(i + by, 0, o);
    setOptions(next);
    save(next);
  };
  return (
    <div className="tb-opts">
      <p className="tb-menu-title">{t.prop.options}</p>
      {prop.type === 'select' && <p className="tb-menu-note">{t.sub.doneHint}</p>}
      <ul className="tb-opts-list">
        {options.map((o, i) => (
          <li key={o.id} className="tb-opt">
            <span className="tb-opt-move">
              <button type="button" aria-label="↑" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" aria-label="↓" disabled={i === options.length - 1} onClick={() => move(i, 1)}>↓</button>
            </span>
            <button
              type="button"
              className="tb-swatch"
              data-color={o.color}
              aria-label={`${t.prop.color}: ${t.colors[o.color]}`}
              onClick={() => {
                const next = options.map((x) => (x.id === o.id ? { ...x, color: COLORS[(COLORS.indexOf(x.color) + 1) % COLORS.length] } : x));
                setOptions(next);
                save(next);
              }}
            />
            <input
              className="tb-opt-name"
              value={o.name}
              maxLength={100}
              aria-label={t.prop.name}
              onChange={(e) => setOptions(options.map((x) => (x.id === o.id ? { ...x, name: e.target.value } : x)))}
              onBlur={() => {
                const next = options.map((x) => ({ ...x, name: x.name.trim() || prop.options.find((p) => p.id === x.id)?.name || '—' }));
                setOptions(next);
                save(next);
              }}
            />
            {prop.type === 'select' && (
              <button
                type="button"
                className="tb-opt-done"
                aria-pressed={!!o.done}
                aria-label={`${t.sub.doneOption}: ${o.name}`}
                title={t.sub.doneOption}
                onClick={() => {
                  const next = options.map((x) => (x.id === o.id ? { ...x, done: !x.done } : x));
                  setOptions(next);
                  save(next);
                }}
              >
                ✓
              </button>
            )}
            <button
              type="button"
              className="tb-opt-x"
              aria-label={`${t.prop.removeOption}: ${o.name}`}
              onClick={() => {
                const next = options.filter((x) => x.id !== o.id);
                setOptions(next);
                save(next);
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="tb-menu-item"
        onClick={() => {
          const next = [...options, { id: newId(), name: freshName(t.prop.optionDefault, options.map((o) => o.name)), color: nextColor(options) }];
          setOptions(next);
          save(next);
        }}
      >
        + {t.prop.addOption}
      </button>
    </div>
  );
}

// Re-ordering a column by dragging its header: the position between the two
// columns it lands between.
export function positionAt(props: Property[], movingId: string, beforeId: string | null): number {
  const rest = props.filter((p) => p.id !== movingId);
  const i = beforeId ? rest.findIndex((p) => p.id === beforeId) : rest.length;
  return positionBetween(rest[i - 1]?.position, rest[i]?.position);
}

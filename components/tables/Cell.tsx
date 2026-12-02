'use client';

import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/brand/Avatar';
import { coerce, nextColor, newId, safeHref, type CellValue, type Property, type SelectOption } from '@/lib/tables';
import type { Formatter } from '@/lib/i18n';
import { Popover } from './Popover';
import { useTable } from './TableContext';

export function Tag({ option, onRemove, removeLabel }: { option: SelectOption; onRemove?: () => void; removeLabel?: string }) {
  return (
    <span className="tb-tag" data-color={option.color}>
      <span className="tb-tag-name">{option.name}</span>
      {onRemove && (
        <button type="button" className="tb-tag-x" onClick={onRemove} aria-label={`${removeLabel ?? '×'}: ${option.name}`}>
          ×
        </button>
      )}
    </span>
  );
}

export function formatDate(date: string, f: Formatter, today: string): string {
  return date.slice(0, 4) === today.slice(0, 4) ? f.dayMonth(date) : f.dayMonthYear(date);
}

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === '/' ? '' : u.pathname;
    return `${u.hostname.replace(/^www\./, '')}${path}`;
  } catch {
    return url;
  }
}

// A cell's value, read-only (grid cells, board and calendar cards).
export function CellView({ prop, value, compact = false }: { prop: Property; value: CellValue | undefined; compact?: boolean }) {
  const { memberById, f, today, locale, me, t } = useTable();
  if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) return null;
  switch (prop.type) {
    case 'text':
      return <span className="tb-text">{String(value)}</span>;
    case 'number':
      return <span className="tb-num num">{new Intl.NumberFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', { maximumFractionDigits: 6 }).format(value as number)}</span>;
    case 'url': {
      const href = safeHref(String(value));
      return href ? (
        <a className="tb-url" href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
          {shortUrl(href)}
        </a>
      ) : (
        <span className="tb-text">{String(value)}</span>
      );
    }
    case 'date':
      return <span className="tb-date num">{formatDate(String(value), f, today)}</span>;
    case 'checkbox':
      return null;
    case 'select': {
      const o = prop.options.find((x) => x.id === value);
      return o ? <Tag option={o} /> : null;
    }
    case 'multi_select':
      return (
        <span className="tb-tags">
          {(value as string[]).map((id) => {
            const o = prop.options.find((x) => x.id === id);
            return o ? <Tag key={id} option={o} /> : null;
          })}
        </span>
      );
    case 'person':
      return (
        <span className="tb-people">
          {(value as string[]).map((id) => {
            const m = memberById.get(id);
            if (!m) return null;
            return (
              <span key={id} className="tb-person" title={m.name}>
                <Avatar name={m.name} src={m.image} className="tb-av" />
                {!compact || (value as string[]).length === 1 ? <span className="tb-person-name">{m.name}{id === me ? ` (${t.pick.you})` : ''}</span> : null}
              </span>
            );
          })}
        </span>
      );
  }
}

function Checkbox({ checked }: { checked: boolean }) {
  return <span className="tb-check" data-on={checked || undefined} aria-hidden="true">{checked ? '✓' : ''}</span>;
}

// An editable cell: in the grid and in the row panel. Text-like types edit in
// place; options and people open a picker; a checkbox flips on click.
export function CellEdit({
  rowId,
  prop,
  value,
  place,
  r,
  c,
}: {
  rowId: string;
  prop: Property;
  value: CellValue | undefined;
  place: 'grid' | 'panel';
  r?: number;
  c?: number;
}) {
  const { ops, t } = useTable();
  const [editing, setEditing] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const nav = place === 'grid' ? { 'data-r': r, 'data-c': c } : {};

  if (prop.type === 'checkbox') {
    return (
      <button
        type="button"
        ref={btn}
        className="tb-cell tb-cell-check"
        role="checkbox"
        aria-checked={value === true}
        aria-label={prop.name}
        onClick={() => ops.setCell(rowId, prop.id, value === true ? null : true)}
        {...nav}
      >
        <Checkbox checked={value === true} />
      </button>
    );
  }

  const textual = prop.type === 'text' || prop.type === 'number' || prop.type === 'url' || prop.type === 'date';
  if (editing && textual) {
    return (
      <InlineInput
        prop={prop}
        value={value}
        multiline={place === 'panel' && prop.type === 'text'}
        onDone={(next, move) => {
          setEditing(false);
          if (next !== undefined && JSON.stringify(next) !== JSON.stringify(value ?? null)) ops.setCell(rowId, prop.id, next);
          if (next === undefined && move !== 'cancel') ops.toast(t.errors.invalid);
          requestAnimationFrame(() => {
            if (move === 'down' && place === 'grid') {
              const below = document.querySelector<HTMLElement>(`[data-r="${(r ?? 0) + 1}"][data-c="${c}"]`);
              (below ?? btn.current)?.focus();
            } else btn.current?.focus();
          });
        }}
      />
    );
  }

  return (
    <>
      <button
        type="button"
        ref={btn}
        className={`tb-cell tb-cell-${prop.type}`}
        aria-label={`${prop.name}`}
        aria-haspopup={textual ? undefined : 'dialog'}
        onClick={() => setEditing(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            setEditing(true);
          } else if ((e.key === 'Backspace' || e.key === 'Delete') && place === 'grid' && value != null) {
            e.preventDefault();
            ops.setCell(rowId, prop.id, null);
          }
        }}
        {...nav}
      >
        <CellView prop={prop} value={value} />
        {place === 'panel' && (value == null || (Array.isArray(value) && !value.length)) && <span className="tb-empty">{t.row.empty}</span>}
      </button>
      {editing && !textual && (
        <Popover anchor={btn.current} onClose={() => setEditing(false)} label={prop.name} className="tb-picker">
          {prop.type === 'person' ? (
            <PersonPicker value={(value as string[] | undefined) ?? []} onChange={(v) => ops.setCell(rowId, prop.id, v.length ? v : null)} />
          ) : (
            <OptionPicker
              prop={prop}
              value={value == null ? [] : Array.isArray(value) ? (value as string[]) : [value as string]}
              onChange={(ids) => {
                ops.setCell(rowId, prop.id, prop.type === 'select' ? ids[0] ?? null : ids.length ? ids : null);
                if (prop.type === 'select') setEditing(false);
              }}
            />
          )}
        </Popover>
      )}
    </>
  );
}

function InlineInput({
  prop,
  value,
  multiline,
  onDone,
}: {
  prop: Property;
  value: CellValue | undefined;
  multiline: boolean;
  onDone: (value: CellValue | undefined, move: 'down' | 'stay' | 'cancel') => void;
}) {
  const [draft, setDraft] = useState(value == null ? '' : String(value));
  const done = useRef(false);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (prop.type === 'date') {
      try {
        el.showPicker?.();
      } catch {}
    } else el.select?.();
  }, [prop.type]);
  const finish = (move: 'down' | 'stay' | 'cancel', raw = draft) => {
    if (done.current) return;
    done.current = true;
    onDone(move === 'cancel' ? value ?? null : coerce(prop, raw), move);
  };
  const common = {
    ref,
    className: `tb-input tb-input-${prop.type}`,
    value: draft,
    'aria-label': prop.name,
    onBlur: () => finish('stay'),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish('cancel');
      } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
        if (multiline && !(e.metaKey || e.ctrlKey)) return; // a new line
        e.preventDefault();
        finish('down');
      }
    },
  };
  if (multiline) {
    return <textarea {...common} rows={Math.min(8, Math.max(2, draft.split('\n').length))} onChange={(e) => setDraft(e.target.value)} />;
  }
  return (
    <input
      {...common}
      type={prop.type === 'date' ? 'date' : prop.type === 'number' ? 'text' : prop.type === 'url' ? 'url' : 'text'}
      inputMode={prop.type === 'number' ? 'decimal' : undefined}
      onChange={(e) => {
        setDraft(e.target.value);
        // A whole date (picked or typed) saves at once.
        if (prop.type === 'date' && e.target.value) finish('stay', e.target.value);
      }}
    />
  );
}

export function OptionPicker({ prop, value, onChange }: { prop: Property; value: string[]; onChange: (ids: string[]) => void }) {
  const { ops, t } = useTable();
  const [q, setQ] = useState('');
  const query = q.trim();
  const shown = prop.options.filter((o) => o.name.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')));
  const exact = prop.options.some((o) => o.name.toLocaleLowerCase('tr') === query.toLocaleLowerCase('tr'));
  const multi = prop.type === 'multi_select';
  const toggle = (id: string) => onChange(multi ? (value.includes(id) ? value.filter((x) => x !== id) : [...value, id]) : value[0] === id ? [] : [id]);
  const create = async () => {
    if (!query || exact) return;
    const option = { id: newId(), name: query.slice(0, 100), color: nextColor(prop.options) };
    await ops.updateProperty(prop.id, { options: [...prop.options, option] });
    onChange(multi ? [...value, option.id] : [option.id]);
    setQ('');
  };
  return (
    <div className="tb-pick">
      {value.length > 0 && (
        <div className="tb-pick-chosen">
          {value.map((id) => {
            const o = prop.options.find((x) => x.id === id);
            return o ? <Tag key={id} option={o} onRemove={() => toggle(id)} removeLabel={t.pick.clear} /> : null;
          })}
        </div>
      )}
      <input
        className="tb-pick-q"
        autoFocus
        value={q}
        placeholder={t.pick.search}
        aria-label={t.pick.search}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (shown.length === 1 && query) toggle(shown[0].id);
            else void create();
          }
        }}
      />
      <ul className="tb-pick-list" role="listbox" aria-multiselectable={multi}>
        {shown.map((o) => (
          <li key={o.id}>
            <button type="button" role="option" aria-selected={value.includes(o.id)} className="tb-pick-item" onClick={() => toggle(o.id)}>
              <Tag option={o} />
              {value.includes(o.id) && <span className="tb-pick-tick" aria-hidden="true">✓</span>}
            </button>
          </li>
        ))}
        {query && !exact && (
          <li>
            <button type="button" className="tb-pick-item tb-pick-new" onClick={() => void create()}>
              {t.pick.create(query)}
            </button>
          </li>
        )}
        {!query && prop.options.length === 0 && <li className="tb-pick-none">{t.pick.none}</li>}
      </ul>
    </div>
  );
}

export function PersonPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { members, me, t } = useTable();
  const [q, setQ] = useState('');
  const query = q.trim().toLocaleLowerCase('tr');
  const shown = members.filter((m) => m.name.toLocaleLowerCase('tr').includes(query));
  // You first, then everyone by name.
  shown.sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : 0));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="tb-pick">
      <input
        className="tb-pick-q"
        autoFocus
        value={q}
        placeholder={t.pick.searchPeople}
        aria-label={t.pick.searchPeople}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && shown.length === 1) {
            e.preventDefault();
            toggle(shown[0].id);
          }
        }}
      />
      <ul className="tb-pick-list" role="listbox" aria-multiselectable>
        {shown.map((m) => (
          <li key={m.id}>
            <button type="button" role="option" aria-selected={value.includes(m.id)} className="tb-pick-item" onClick={() => toggle(m.id)}>
              <span className="tb-person">
                <Avatar name={m.name} src={m.image} className="tb-av" />
                <span className="tb-person-name">
                  {m.name}
                  {m.id === me && <span className="muted"> ({t.pick.you})</span>}
                </span>
              </span>
              {value.includes(m.id) && <span className="tb-pick-tick" aria-hidden="true">✓</span>}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="tb-pick-none">{t.pick.none}</li>}
      </ul>
    </div>
  );
}

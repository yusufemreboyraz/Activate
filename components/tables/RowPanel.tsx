'use client';

import { useEffect, useRef, useState } from 'react';
import { LIMITS, toggleTask, type Row } from '@/lib/tables';
import { CellEdit } from './Cell';
import { TypeIcon } from './icons';
import { Markdown } from './Markdown';
import { RowMenu } from './RowMenu';
import { ParentLine, SubtaskList } from './Subtasks';
import { useTable } from './TableContext';

function when(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

// A row opened at the side (?r=): its title, every column, the description.
// Escape closes it; ↑/↓ (outside a field) step through the rows of the view.
export function RowPanel({ row, order, onClose, onGo }: { row: Row; order: string[]; onClose: () => void; onGo: (rowId: string) => void }) {
  const { table, ops, t, locale } = useTable();
  const panel = useRef<HTMLElement>(null);
  const i = order.indexOf(row.id);
  const prev = i > 0 ? order[i - 1] : null;
  const next = i >= 0 && i < order.length - 1 ? order[i + 1] : null;

  useEffect(() => {
    panel.current?.focus();
  }, [row.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const inField = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.closest('.tb-pop') || document.querySelector('dialog[open]');
      if (inField) return;
      const go = e.key === 'ArrowUp' ? prev : e.key === 'ArrowDown' ? next : null;
      if (e.key === 'Escape') onClose();
      else if (go && panel.current?.contains(el)) {
        e.preventDefault();
        onGo(go);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose, onGo, prev, next]);

  return (
    <>
      <button type="button" className="tb-scrim" aria-label={t.row.close} tabIndex={-1} onClick={onClose} />
      <aside ref={panel} className="tb-panel" aria-label={row.title || t.untitled} tabIndex={-1}>
        <div className="tb-panel-bar">
          <button type="button" className="tb-icon-btn" onClick={onClose} aria-label={t.row.close}>
            ✕
          </button>
          <span className="tb-panel-nav">
            <button type="button" className="tb-icon-btn" disabled={!prev} onClick={() => prev && onGo(prev)} aria-label={t.row.prev}>
              ↑
            </button>
            <button type="button" className="tb-icon-btn" disabled={!next} onClick={() => next && onGo(next)} aria-label={t.row.next}>
              ↓
            </button>
          </span>
          <span className="tb-panel-where">
            {table.icon} {table.name}
          </span>
          <RowMenu row={row} onOpen={() => panel.current?.focus()} />
        </div>
        <div className="tb-panel-body">
          {row.parentId && (
            <div className="tb-panel-parent">
              <ParentLine row={row} onOpen={onGo} />
              <button type="button" className="tb-linkish" onClick={() => ops.setParent(row.id, null)}>
                {t.sub.detach}
              </button>
            </div>
          )}
          <PanelTitle key={row.id} row={row} />
          <dl className="tb-props">
            {table.properties.map((p) => (
              <div key={p.id} className="tb-prop">
                <dt>
                  <TypeIcon type={p.type} />
                  <span>{p.name}</span>
                </dt>
                <dd>
                  <CellEdit rowId={row.id} prop={p} value={row.values[p.id]} place="panel" />
                </dd>
              </div>
            ))}
          </dl>
          {!row.parentId && <SubtaskList row={row} onGo={onGo} />}
          <Body key={`b-${row.id}`} row={row} />
          <p className="tb-panel-meta">
            {t.row.created(row.createdBy, when(row.createdAt, locale))}
            <br />
            {t.row.edited(row.updatedBy, when(row.updatedAt, locale))}
          </p>
        </div>
      </aside>
    </>
  );
}

function PanelTitle({ row }: { row: Row }) {
  const { ops, t } = useTable();
  const [draft, setDraft] = useState(row.title);
  const save = () => {
    if (draft.trim() !== row.title) ops.setTitle(row.id, draft.slice(0, LIMITS.text));
  };
  return (
    <textarea
      className="tb-panel-title"
      value={draft}
      placeholder={t.untitled}
      aria-label={t.titleCol}
      rows={1}
      maxLength={LIMITS.text}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
      ref={(el) => {
        if (el) {
          el.style.height = 'auto';
          el.style.height = `${el.scrollHeight}px`;
        }
      }}
    />
  );
}

function Body({ row }: { row: Row }) {
  const { ops, t } = useTable();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(row.body);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) area.current?.focus();
  }, [editing]);
  const save = () => {
    setEditing(false);
    if (draft !== row.body) ops.setBody(row.id, draft.slice(0, LIMITS.body));
  };
  return (
    <section className="tb-body" aria-label={t.row.body}>
      <h3 className="tb-body-h">{t.row.body}</h3>
      {editing ? (
        <>
          <textarea
            ref={area}
            className="tb-body-in"
            value={draft}
            placeholder={t.row.bodyEmpty}
            maxLength={LIMITS.body}
            rows={Math.max(6, draft.split('\n').length + 1)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
                e.preventDefault();
                e.stopPropagation();
                save();
              }
            }}
          />
          <button type="button" className="btn btn-ghost tb-body-done" onMouseDown={(e) => e.preventDefault()} onClick={save}>
            {t.row.done}
          </button>
        </>
      ) : row.body ? (
        <div
          className="tb-body-view"
          role="button"
          tabIndex={0}
          aria-label={t.row.bodyEdit}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a, input')) return;
            setDraft(row.body);
            setEditing(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.target === e.currentTarget) {
              e.preventDefault();
              setDraft(row.body);
              setEditing(true);
            }
          }}
        >
          <Markdown source={row.body} onToggle={(line) => ops.setBody(row.id, toggleTask(row.body, line))} />
        </div>
      ) : (
        <button
          type="button"
          className="tb-body-empty"
          onClick={() => {
            setDraft('');
            setEditing(true);
          }}
        >
          {t.row.bodyEmpty}
        </button>
      )}
    </section>
  );
}

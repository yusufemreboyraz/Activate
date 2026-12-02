'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { Row } from '@/lib/tables';
import { Popover } from './Popover';
import { ParentPicker } from './Subtasks';
import { useTable } from './TableContext';

// "⋯" on a row or card: open, duplicate, delete (with undo), plus whatever a
// view adds (a board's "move to").
export function RowMenu({ row, onOpen, extra }: { row: Row; onOpen: () => void; extra?: (close: () => void) => ReactNode }) {
  const { table, ops, t } = useTable();
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const hasKids = table.rows.some((r) => r.parentId === row.id);
  const btn = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    setPicking(false);
  };
  return (
    <>
      <button
        type="button"
        ref={btn}
        className="tb-more"
        aria-label={`${t.more}: ${row.title || t.untitled}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        ⋯
      </button>
      {open && (
        <Popover anchor={btn.current} onClose={close} align="end" label={t.more}>
          {picking ? (
            <ParentPicker
              row={row}
              onPick={(parentId) => {
                close();
                ops.setParent(row.id, parentId);
              }}
            />
          ) : (
          <ul className="tb-menu" role="menu">
            <li>
              <button type="button" role="menuitem" className="tb-menu-item" onClick={() => (close(), onOpen())}>
                ↗ {t.open}
              </button>
            </li>
            {extra?.(close)}
            <li>
              <button type="button" role="menuitem" className="tb-menu-item" onClick={() => (close(), void ops.duplicateRow(row.id))}>
                ⧉ {t.row.duplicate}
              </button>
            </li>
            {row.parentId ? (
              <li>
                <button type="button" role="menuitem" className="tb-menu-item" onClick={() => (close(), ops.setParent(row.id, null))}>
                  ↰ {t.sub.detach}
                </button>
              </li>
            ) : (
              !hasKids && (
                <li>
                  <button type="button" role="menuitem" className="tb-menu-item" onClick={() => setPicking(true)}>
                    ↳ {t.sub.makeSub}
                  </button>
                </li>
              )
            )}
            <li>
              <button type="button" role="menuitem" className="tb-menu-item tb-menu-danger" onClick={() => (close(), ops.deleteRow(row.id))}>
                × {t.row.remove}
              </button>
            </li>
          </ul>
          )}
        </Popover>
      )}
    </>
  );
}

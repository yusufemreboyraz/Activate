'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { createTableAction, deleteTableAction } from '@/app/(app)/tables/actions';
import { messages, type Locale } from '@/lib/i18n';
import { TEMPLATES } from '@/lib/tables';
import { useConfirm } from './Confirm';
import { Popover } from './Popover';

// "New table": pick a template; the table opens once it exists.
// `compact`: a small "+" (the sidebar's Tables heading).
export function NewTable({ workspaceId, locale, inline = false, compact = false }: { workspaceId: string; locale: Locale; inline?: boolean; compact?: boolean }) {
  const t = messages(locale).tables;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const btn = useRef<HTMLButtonElement>(null);
  const create = (key: (typeof TEMPLATES)[number]['key']) =>
    start(async () => {
      const r = await createTableAction(workspaceId, key);
      if (r && !r.ok) setError(t.errors[r.error] ?? t.errors.invalid);
    });
  const list = (
    <ul className="tb-templates">
      {TEMPLATES.map((tpl) => (
        <li key={tpl.key}>
          <button type="button" className="tb-template" disabled={pending} onClick={() => create(tpl.key)}>
            <span className="tb-template-icon" aria-hidden="true">{tpl.icon}</span>
            <span className="tb-template-name">{'label' in t.templates[tpl.key] ? (t.templates[tpl.key] as { label: string }).label : t.templates[tpl.key].name}</span>
            <span className="tb-template-desc">{t.templates[tpl.key].desc}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  if (inline)
    return (
      <>
        {list}
        {error && <p className="formerr" role="alert">{error}</p>}
      </>
    );
  return (
    <>
      {compact ? (
        <button type="button" ref={btn} className="sb-plus" aria-label={t.newTable} title={t.newTable} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          +
        </button>
      ) : (
        <button type="button" ref={btn} className="btn btn-pop" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          + {t.newTable}
        </button>
      )}
      {open && (
        <Popover anchor={btn.current} onClose={() => setOpen(false)} align={compact ? 'start' : 'end'} label={t.pickTemplate} className="tb-pop-templates">
          <p className="tb-menu-title">{t.pickTemplate}</p>
          {list}
          {error && <p className="formerr" role="alert">{error}</p>}
        </Popover>
      )}
    </>
  );
}

// Delete from the list, for the table's creator or an admin.
export function TableCardMenu({ tableId, name, locale }: { tableId: string; name: string; locale: Locale }) {
  const t = messages(locale).tables;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const { dialog, ask } = useConfirm({ cancel: t.table.cancel, confirm: t.table.confirm });
  return (
    <>
      <button type="button" ref={btn} className="tb-more tb-tcard-more" aria-label={`${t.table.menu}: ${name}`} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
        ⋯
      </button>
      {open && (
        <Popover anchor={btn.current} onClose={() => setOpen(false)} align="end" label={t.table.menu}>
          <ul className="tb-menu" role="menu">
            <li>
              <button
                type="button"
                role="menuitem"
                className="tb-menu-item tb-menu-danger"
                onClick={async () => {
                  setOpen(false);
                  if (!(await ask(t.table.removeTitle(name), t.table.removeBody))) return;
                  const r = await deleteTableAction(tableId);
                  if (r.ok) router.refresh();
                }}
              >
                × {t.table.remove}
              </button>
            </li>
          </ul>
        </Popover>
      )}
      {dialog}
    </>
  );
}

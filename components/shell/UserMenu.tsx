'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { signOutAction } from '@/app/actions';
import { Avatar } from '@/components/brand/Avatar';
import { TOUR_EVENT } from '@/components/tour/FeatureTour';
import { messages, type Locale } from '@/lib/i18n';

// `up`: opens above the button (at the foot of the sidebar).
export function UserMenu({ name, email, image, isAdmin, locale, up = false }: { name: string; email: string; image: string | null; isAdmin: boolean; locale: Locale; up?: boolean }) {
  const t = messages(locale);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const first = name.split(/\s+/)[0] ?? name;

  return (
    <div className={`menu${up ? ' is-up' : ''}`} ref={ref}>
      <button ref={btn} type="button" className="menu-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <Avatar name={name} src={image} />
        <span className="menu-name">{up ? name : first}</span>
        <span aria-hidden="true">{open === !up ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="menu-pop" id={id}>
          <div className="menu-who"><b>{name}</b><span>{email}</span></div>
          {isAdmin && (
            <a className="menu-item" href="/api/slack/install">
              <span aria-hidden="true">＋</span> {t.menu.connect}
            </a>
          )}
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event(TOUR_EVENT));
            }}
          >
            <span aria-hidden="true">✦</span> {t.tour.replay}
          </button>
          <form action={signOutAction}>
            <button type="submit" className="menu-item"><span aria-hidden="true">←</span> {t.menu.signOut}</button>
          </form>
        </div>
      )}
    </div>
  );
}

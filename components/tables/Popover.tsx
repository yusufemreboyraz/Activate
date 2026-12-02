'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// A small floating panel anchored to an element: menus, pickers, the filter
// and sort editors. It sits in a portal (so a scrolling grid never clips it),
// flips above or left when there is no room, and closes on Escape or a press
// outside both it and its anchor.
export function Popover({
  anchor,
  onClose,
  children,
  className = '',
  label,
  align = 'start',
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  label?: string;
  align?: 'start' | 'end';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor) return;
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const el = ref.current;
      const w = el?.offsetWidth ?? 280;
      const h = el?.offsetHeight ?? 200;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = align === 'end' ? a.right - w : a.left;
      left = Math.max(8, Math.min(left, vw - w - 8));
      let top = a.bottom + 6;
      if (top + h > vh - 8 && a.top - h - 6 > 8) top = a.top - h - 6;
      top = Math.max(8, Math.min(top, vh - h - 8));
      setPos({ top, left });
    };
    place();
    const ro = new ResizeObserver(place);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, align]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchor?.contains(target)) return;
      // A press inside another popover opened from this one keeps both open.
      if ((target as Element).closest?.('.tb-pop')) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        anchor?.focus();
      }
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [anchor, onClose]);

  if (!anchor || typeof document === 'undefined') return null;
  return createPortal(
    <div
      ref={ref}
      className={`tb-pop ${className}`}
      role="dialog"
      aria-label={label}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? 'visible' : 'hidden' }}
    >
      {children}
    </div>,
    document.body
  );
}

// A popover's open state and the element it hangs from.
export function usePopover<T extends string = string>() {
  const [open, setOpen] = useState<{ key: T; el: HTMLElement } | null>(null);
  return {
    open,
    show: (key: T, el: HTMLElement) => setOpen((o) => (o?.key === key && o.el === el ? null : { key, el })),
    close: () => setOpen(null),
  };
}

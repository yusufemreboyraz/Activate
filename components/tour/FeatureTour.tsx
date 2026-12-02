'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { markTourSeen } from '@/app/actions';
import { messages, type Locale } from '@/lib/i18n';

// The tour points at the real controls, page by page. A step whose control is
// not on the page (no plan yet, a narrow screen) shows centred instead, so the
// text is never lost.
// path null: the step's control is on every page (the tabs).
const ALL_STEPS: { key: string; path: '/' | '/office-hours' | null; target: string | null }[] = [
  { key: 'tab', path: '/', target: '.sb-nav a[href^="/office-hours"]' },
  { key: 'week', path: '/office-hours', target: '.ohme' },
  { key: 'edit', path: '/office-hours', target: '.ohme a[href^="/office-hours/edit"]' },
  { key: 'excuse', path: '/office-hours', target: '.ohme-actions [data-excuse]' },
  { key: 'team', path: '/office-hours', target: '.ohgrid' },
  { key: 'slack', path: '/office-hours', target: null },
  { key: 'tables', path: null, target: '.sb-nav a.sb-sec-title[href^="/tables"]' },
];

// Steps added since an earlier tour: shown on their own to people who
// finished that one.
const NEW_SINCE: Record<string, string[]> = { 'office-hours-1': ['tables'] };

export const TOUR_EVENT = 'activate:tour';
const PAD = 6;

type Box = { top: number; left: number; width: number; height: number };

export function FeatureTour({ tourId, autoStart, seen, locale }: { tourId: string; autoStart: boolean; seen: string | null; locale: Locale }) {
  const t = messages(locale).tour;
  const only = seen ? NEW_SINCE[seen] : undefined;
  const [onlyNew, setOnlyNew] = useState(Boolean(autoStart && only));
  const STEPS = onlyNew && only ? ALL_STEPS.filter((s) => only.includes(s.key)) : ALL_STEPS;
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [phase, setPhase] = useState<'idle' | 'intro' | 'step'>(autoStart ? 'intro' : 'idle');
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [ready, setReady] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const step = STEPS[index]!;
  const count = STEPS.length;

  const close = useCallback(() => {
    setPhase('idle');
    setBox(null);
    void markTourSeen(tourId);
  }, [tourId]);

  // Replay from the user menu.
  useEffect(() => {
    const start = () => {
      setOnlyNew(false);
      setIndex(0);
      setPhase('step');
    };
    window.addEventListener(TOUR_EVENT, start);
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, []);

  // Go to the step's page, keeping the workspace.
  useEffect(() => {
    if (phase !== 'step') return;
    const onPage = step.path == null || (step.path === '/' ? path === '/' : path.startsWith(step.path));
    if (!onPage && step.path) {
      setReady(false);
      const w = params.get('w');
      router.push(`${step.path}${w ? `?w=${encodeURIComponent(w)}` : ''}`);
    }
  }, [phase, step, path, params, router]);

  // Find the control (it may render a moment after navigation) and follow it.
  useLayoutEffect(() => {
    if (phase !== 'step') return;
    const onPage = step.path == null || (step.path === '/' ? path === '/' : path.startsWith(step.path));
    if (!onPage) return;
    let frame = 0;
    let tries = 0;
    let el: Element | null = null;
    const measure = () => {
      if (!el) return setBox(null);
      const r = el.getBoundingClientRect();
      setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
    };
    const find = () => {
      el = step.target ? document.querySelector(step.target) : null;
      // A control in the closed phone drawer is off screen: show the step centred.
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.right <= 0 || r.width === 0) el = null;
      }
      if (step.target && !el && tries++ < 40) {
        frame = window.requestAnimationFrame(find);
        return;
      }
      if (el) {
        const r = el.getBoundingClientRect();
        // Tall targets (a whole section): keep their top in view, not the middle.
        el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? 'start' : 'center', behavior: 'instant' as ScrollBehavior });
      }
      measure();
      setReady(true);
    };
    find();
    const onMove = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [phase, step, path]);

  useEffect(() => {
    if (phase === 'step' && ready) title.current?.focus();
  }, [phase, ready, index]);

  useEffect(() => {
    if (phase === 'idle') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (phase !== 'step') return;
      if (e.key === 'ArrowRight' && index < count - 1) setIndex((i) => i + 1);
      if (e.key === 'ArrowLeft' && index > 0) setIndex((i) => i - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [phase, index, count, close]);

  if (phase === 'idle') return null;

  if (phase === 'intro') {
    return (
      <aside className="tour-intro" role="dialog" aria-labelledby="tour-intro-title" aria-describedby="tour-intro-body">
        <span className="tour-new" aria-hidden="true">{t.introKicker}</span>
        <h2 id="tour-intro-title" className="tour-intro-title">{onlyNew ? t.introTitleNew : t.introTitle}</h2>
        <p id="tour-intro-body">{onlyNew ? t.introBodyNew : t.introBody}</p>
        <div className="tour-actions">
          <button
            type="button"
            className="btn btn-pop"
            onClick={() => {
              setIndex(0);
              setPhase('step');
            }}
          >
            {t.start}
          </button>
          <button type="button" className="btn btn-ghost" onClick={close}>{t.later}</button>
        </div>
      </aside>
    );
  }

  const [heading, body] = t.steps[step.key]!;
  const last = index === STEPS.length - 1;

  // Balloon under the control when there is room, else above; centred when
  // there is no control. Narrow screens get a bottom sheet (CSS).
  let style: React.CSSProperties | undefined;
  let side: 'below' | 'above' | 'center' = 'center';
  if (box && typeof window !== 'undefined') {
    const width = Math.min(360, window.innerWidth - 32);
    const left = Math.max(16, Math.min(box.left, window.innerWidth - width - 16));
    const below = box.top + box.height + 14;
    if (below + 220 < window.innerHeight || box.top < 240) {
      side = 'below';
      style = { top: Math.min(below, window.innerHeight - 220), left, width };
    } else {
      side = 'above';
      style = { bottom: window.innerHeight - box.top + 14, left, width };
    }
  }

  return (
    <div className="tour" aria-live="polite">
      {box ? (
        <div className="tour-spot" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} aria-hidden="true" />
      ) : (
        <div className="tour-dim" aria-hidden="true" />
      )}
      {ready && (
        <div ref={card} className={`tour-card is-${side}`} style={style} role="dialog" aria-labelledby="tour-title" aria-describedby="tour-body">
          <div className="tour-head">
            <span className="tour-count num">{t.step(index + 1, STEPS.length)}</span>
            <button type="button" className="tour-x" onClick={close} aria-label={t.skip}>×</button>
          </div>
          <h2 id="tour-title" className="tour-title" tabIndex={-1} ref={title}>{heading}</h2>
          <p id="tour-body">{body}</p>
          <div className="tour-actions">
            {index > 0 && <button type="button" className="btn btn-ghost" onClick={() => setIndex(index - 1)}>{t.back}</button>}
            <button type="button" className="btn btn-pop" onClick={() => (last ? close() : setIndex(index + 1))}>{last ? t.done : t.next}</button>
          </div>
          <ol className="tour-dots" aria-hidden="true">
            {STEPS.map((s, i) => <li key={s.key} className={i === index ? 'is-on' : ''} />)}
          </ol>
        </div>
      )}
    </div>
  );
}

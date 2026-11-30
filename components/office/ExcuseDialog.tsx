'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { createExcuseAction, deleteExcuseAction, type ExcuseState } from '@/app/(app)/office-hours/actions';
import { addDays } from '@/lib/time';
import { clampRange, excuseWindow, inDateRange, MAX_REASON } from '@/lib/officeHours';
import { messages, type Locale } from '@/lib/i18n';

export interface ExcuseChoice {
  key: string; // "date|startMin|endMin", posted as is
  date: string; // YYYY-MM-DD
  dayLabel: string; // "Yarın · 1 Aralık"
  range: string; // "14:00–18:00"
  status: string; // the status word, for blocks already under way or over
  current: { id: string; reason: string } | null; // existing excuse, replaced on submit
}

type Preset = 'today' | 'tomorrow' | 'week' | 'custom';

// The excuse dialog. It opens from the "Mazeret yaz" button (data-excuse="")
// or from one office hour (data-excuse="<key>"), anywhere on the page: the
// buttons are server-rendered, so the dialog listens for their clicks.
//
// Pick when (today, tomorrow, the next 7 days, or a date range); every office
// hour in that range is ticked and can be unticked; then why, from a quick
// reason or in your own words. One reason covers every hour picked.
export function ExcuseDialog({
  choices,
  today,
  workspaceId,
  userId,
  personName,
  hasChannel,
  backHref,
  openKey,
  locale,
}: {
  choices: ExcuseChoice[];
  today: string;
  workspaceId: string;
  userId: string;
  personName: string | null; // null when it is the viewer's own
  hasChannel: boolean;
  backHref: string; // where to land after deleting an excuse
  openKey: string | null; // open on load for this hour (from a Slack link)
  locale: Locale;
}) {
  const t = messages(locale).office.excuseForm;
  const ref = useRef<HTMLDialogElement>(null);
  const allowed = useMemo(() => excuseWindow(today), [today]);
  const tomorrow = addDays(today, 1);
  const [state, action, pending] = useActionState<ExcuseState, FormData>(createExcuseAction, null);

  const [range, setRange] = useState({ from: today, to: today });
  const [preset, setPreset] = useState<Preset>('today');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<ExcuseChoice | null>(null); // the hour it was opened from
  const [reason, setReason] = useState('');

  const visible = inDateRange(choices, range.from, range.to);

  const choose = (next: Preset, from: string, to: string) => {
    const r = clampRange(from, to, allowed);
    setPreset(next);
    setRange(r);
    setPicked(new Set(inDateRange(choices, r.from, r.to).map((c) => c.key)));
  };

  const open = (key: string) => {
    const hit = key ? choices.find((c) => c.key === key) ?? null : null;
    setFocus(hit);
    setReason('');
    if (hit) {
      setPreset(hit.date === today ? 'today' : hit.date === tomorrow ? 'tomorrow' : 'custom');
      setRange({ from: hit.date, to: hit.date });
      setPicked(new Set([hit.key]));
    } else {
      // Start from the first day that has something to excuse.
      const first = choices.find((c) => c.date >= today) ?? choices[0];
      const day = first?.date ?? today;
      choose(day === today ? 'today' : day === tomorrow ? 'tomorrow' : 'custom', day, day);
    }
    ref.current?.showModal();
  };

  // Clicks on any [data-excuse] button on the page open the dialog.
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-excuse]');
      if (!el) return;
      e.preventDefault();
      openRef.current(el.getAttribute('data-excuse') ?? '');
    };
    document.addEventListener('click', onClick);
    if (openKey) openRef.current(openKey);
    return () => document.removeEventListener('click', onClick);
  }, [openKey]);

  const toggle = (key: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const days: { label: string; items: ExcuseChoice[] }[] = [];
  for (const c of visible) {
    const last = days[days.length - 1];
    if (last && last.label === c.dayLabel) last.items.push(c);
    else days.push({ label: c.dayLabel, items: [c] });
  }
  const count = visible.filter((c) => picked.has(c.key)).length;
  const replaced = visible.filter((c) => picked.has(c.key) && c.current).length;
  const goneRef = useRef<HTMLInputElement>(null);
  const first = allowed[0] ?? today;
  const last = allowed[allowed.length - 1] ?? today;

  return (
    <dialog
      ref={ref}
      className="xdialog"
      aria-labelledby="xdialog-title"
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself) closes it.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="xdialog-body">
        <div className="xdialog-head">
          <h2 id="xdialog-title" className="xdialog-title">{personName ? t.titleOther(personName) : t.title}</h2>
          <button type="button" className="xdialog-x" onClick={() => ref.current?.close()} aria-label={messages(locale).office.close}>×</button>
        </div>

        {focus?.current && (
          <div className="xdialog-current">
            <p>
              <b>{t.currentTitle}</b> · {focus.dayLabel} {focus.range}
            </p>
            <q>{focus.current.reason}</q>
            <form action={deleteExcuseAction} onSubmit={() => goneRef.current && (goneRef.current.value = `${backHref}&gone=${Date.now()}`)}>
              <input type="hidden" name="id" value={focus.current.id} />
              <input ref={goneRef} type="hidden" name="next" value={backHref} />
              <button type="submit" className="btn btn-ghost btn-sm">{t.delete}</button>
            </form>
          </div>
        )}

        {choices.length === 0 ? (
          <p className="muted">{t.none}</p>
        ) : (
          <form action={action} className="excuseform">
            <input type="hidden" name="w" value={workspaceId} />
            <input type="hidden" name="u" value={userId} />

            <fieldset className="xdialog-when">
              <legend>{t.when}</legend>
              <div className="xdialog-presets">
                {(
                  [
                    ['today', t.today, today, today],
                    ['tomorrow', t.tomorrow, tomorrow, tomorrow],
                    ['week', t.week, today, last],
                  ] as const
                ).map(([p, label, from, to]) => (
                  <button key={p} type="button" className={`chip${preset === p ? ' is-on' : ''}`} aria-pressed={preset === p} onClick={() => choose(p, from, to)}>
                    {label}
                  </button>
                ))}
                <button type="button" className={`chip${preset === 'custom' ? ' is-on' : ''}`} aria-pressed={preset === 'custom'} onClick={() => choose('custom', range.from, range.to)}>
                  {t.pickDates}
                </button>
              </div>
              {preset === 'custom' && (
                <div className="xdialog-dates">
                  <label>
                    <span>{t.from}</span>
                    <input type="date" min={first} max={last} value={range.from} onChange={(e) => e.target.value && choose('custom', e.target.value, range.to < e.target.value ? e.target.value : range.to)} />
                  </label>
                  <span aria-hidden="true">→</span>
                  <label>
                    <span>{t.to}</span>
                    <input type="date" min={first} max={last} value={range.to} onChange={(e) => e.target.value && choose('custom', range.from > e.target.value ? e.target.value : range.from, e.target.value)} />
                  </label>
                  <p className="xdialog-hint">{t.window}</p>
                </div>
              )}
            </fieldset>

            <fieldset className="excuse-pick">
              <legend>{t.pick}</legend>
              {days.length === 0 && <p className="muted">{t.noneInRange}</p>}
              {days.map((d) => (
                <div key={d.label} className="excuse-day">
                  <b className="excuse-day-name">{d.label}</b>
                  <div className="excuse-day-opts">
                    {d.items.map((c) => (
                      <label key={c.key} className="excuse-opt">
                        <input type="checkbox" name="block" value={c.key} checked={picked.has(c.key)} onChange={() => toggle(c.key)} />
                        <span className="num">{c.range}</span>
                        {c.status && <span className="excuse-st">{c.status}</span>}
                        {c.current && <span className="excuse-cur">{t.had(c.current.reason)}</span>}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </fieldset>

            <fieldset className="xdialog-why">
              <legend>{t.why}</legend>
              <div className="xdialog-quick">
                {t.quick.map((q) => (
                  <button key={q} type="button" className={`chip${reason === q ? ' is-on' : ''}`} aria-pressed={reason === q} onClick={() => setReason(q)}>
                    {q}
                  </button>
                ))}
              </div>
              <label className="excuse-reason">
                <span className="sr-only">{t.reason}</span>
                <textarea name="reason" rows={2} maxLength={MAX_REASON} required placeholder={t.placeholder} value={reason} onChange={(e) => setReason(e.target.value)} />
                <span className="excuse-count num" aria-hidden="true">{reason.length}/{MAX_REASON}</span>
              </label>
            </fieldset>

            <p className={`xdialog-will${count ? '' : ' is-none'}`} aria-live="polite">{t.will(count, replaced)}</p>
            {hasChannel && (
              <label className="excuse-notify">
                <input type="checkbox" name="notify" defaultChecked />
                <span>{t.notify}</span>
              </label>
            )}
            {state?.error && <p className="formerr" role="alert">{t.errors[state.error]}</p>}
            <div className="xdialog-actions">
              <button type="submit" className="btn btn-pop" disabled={pending || count === 0}>{pending ? t.sending : t.send}</button>
              <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>{messages(locale).office.editor.copyCancel}</button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

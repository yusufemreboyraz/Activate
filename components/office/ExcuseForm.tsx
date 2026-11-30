'use client';

import { useActionState, useState } from 'react';
import { createExcuseAction, type ExcuseState } from '@/app/(app)/office-hours/actions';
import { MAX_REASON } from '@/lib/officeHours';
import { messages, type Locale } from '@/lib/i18n';

export interface ExcuseChoice {
  key: string; // "date|startMin|endMin", posted as is
  dayLabel: string; // "Yarın · 1 Aralık"
  range: string; // "14:00–18:00"
  status: string; // the status word, for blocks already under way or over
  current: string | null; // existing excuse, replaced on submit
}

// Pick one or more office hours, write one reason. Grouped by day.
export function ExcuseForm({
  choices,
  preselect,
  workspaceId,
  userId,
  hasChannel,
  locale,
}: {
  hasChannel: boolean;
  choices: ExcuseChoice[];
  preselect: string | null;
  workspaceId: string;
  userId: string;
  locale: Locale;
}) {
  const t = messages(locale).office.excuseForm;
  const [state, action, pending] = useActionState<ExcuseState, FormData>(createExcuseAction, null);
  const [reason, setReason] = useState('');

  if (choices.length === 0) return <p className="muted">{t.none}</p>;

  const days: { label: string; items: ExcuseChoice[] }[] = [];
  for (const c of choices) {
    const last = days[days.length - 1];
    if (last && last.label === c.dayLabel) last.items.push(c);
    else days.push({ label: c.dayLabel, items: [c] });
  }

  return (
    <form action={action} className="excuseform">
      <input type="hidden" name="w" value={workspaceId} />
      <input type="hidden" name="u" value={userId} />
      <fieldset className="excuse-pick">
        <legend>{t.pick}</legend>
        {days.map((d) => (
          <div key={d.label} className="excuse-day">
            <b className="excuse-day-name">{d.label}</b>
            {d.items.map((c) => (
              <label key={c.key} className="excuse-opt">
                <input type="checkbox" name="block" value={c.key} defaultChecked={c.key === preselect} />
                <span className="num">{c.range}</span>
                {c.status && <span className="excuse-st">{c.status}</span>}
                {c.current && <span className="excuse-cur">{t.had(c.current)}</span>}
              </label>
            ))}
          </div>
        ))}
      </fieldset>
      <label className="excuse-reason">
        <span>{t.reason}</span>
        <textarea
          name="reason"
          rows={2}
          maxLength={MAX_REASON}
          required
          placeholder={t.placeholder}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <span className="excuse-count num" aria-hidden="true">{reason.length}/{MAX_REASON}</span>
      </label>
      {hasChannel && (
        <label className="excuse-notify">
          <input type="checkbox" name="notify" defaultChecked />
          <span>{t.notify}</span>
        </label>
      )}
      {state?.error && <p className="formerr" role="alert">{t.errors[state.error]}</p>}
      <div>
        <button type="submit" className="btn btn-pop" disabled={pending}>{pending ? t.sending : t.send}</button>
      </div>
    </form>
  );
}

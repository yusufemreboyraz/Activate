'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// A centred confirmation for something that cannot be undone from the page
// (deleting a table or a column). `ask` resolves true on confirm.
export function useConfirm(labels: { cancel: string; confirm: string }) {
  const [q, setQ] = useState<{ title: string; body: string; resolve: (ok: boolean) => void } | null>(null);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (q && d && !d.open) d.showModal();
  }, [q]);

  const answer = useCallback(
    (ok: boolean) => {
      q?.resolve(ok);
      ref.current?.close();
      setQ(null);
    },
    [q]
  );

  const ask = useCallback((title: string, body: string) => new Promise<boolean>((resolve) => setQ({ title, body, resolve })), []);

  const dialog = q ? (
    <dialog ref={ref} className="xdialog tb-confirm" role="alertdialog" aria-labelledby="tb-confirm-title" onCancel={() => answer(false)}>
      <div className="xdialog-body">
        <h2 id="tb-confirm-title" className="xdialog-title">{q.title}</h2>
        <p className="lede">{q.body}</p>
        <div className="xdialog-actions">
          <button type="button" className="btn btn-ghost" onClick={() => answer(false)} autoFocus>
            {labels.cancel}
          </button>
          <button type="button" className="btn tb-danger" onClick={() => answer(true)}>
            {labels.confirm}
          </button>
        </div>
      </div>
    </dialog>
  ) : null;

  return { dialog, ask };
}

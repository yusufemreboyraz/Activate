'use client';

import { useState } from 'react';

// Copies a ready-made text (e.g. a message to forward to a Slack admin).
export function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          } catch {
            window.prompt(label, text);
          }
        }}
      >
        {label}
      </button>
      <span className="notice-done" role="status">{copied ? done : ''}</span>
    </>
  );
}

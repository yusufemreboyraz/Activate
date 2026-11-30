import type { Presence as P } from '@/lib/dashboard';
import { messages, type Locale } from '@/lib/i18n';

// A sticker with the word: colour never carries the state alone.
export function Presence({ value, locale, className = '' }: { value: P; locale: Locale; className?: string }) {
  const word = messages(locale).presence[value];
  return (
    <span className={`presence ${className}`}>
      <span className={`sticker is-${value}`}>
        {value === 'active' && <span aria-hidden="true">●</span>}
        {word}
      </span>
    </span>
  );
}

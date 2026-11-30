'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { messages, type Locale } from '@/lib/i18n';

// Today · Office hours, for the workspace in the URL.
export function PageTabs({ locale }: { locale: Locale }) {
  const t = messages(locale).office.nav;
  const path = usePathname();
  const w = useSearchParams().get('w');
  const q = w ? `?w=${encodeURIComponent(w)}` : '';
  const office = path.startsWith('/office-hours');
  return (
    <nav className="tabs" aria-label={t.label}>
      <Link className="tab" href={`/${q}`} aria-current={!office && path === '/' ? 'page' : undefined}>{t.today}</Link>
      <Link className="tab" href={`/office-hours${q}`} aria-current={office ? 'page' : undefined}>{t.office}</Link>
    </nav>
  );
}

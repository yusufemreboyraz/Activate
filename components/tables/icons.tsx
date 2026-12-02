import type { Layout, PropertyType } from '@/lib/tables';

// Small line icons for column types and view layouts; they take the text colour.
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const TYPE_PATHS: Record<PropertyType | 'title', React.ReactNode> = {
  title: <path d="M4 6h16M4 12h10M4 18h13" />,
  text: <path d="M4 7h16M4 12h16M4 17h10" />,
  number: <path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16" />,
  select: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m9 11 3 3 3-3" />
    </>
  ),
  multi_select: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  person: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  date: (
    <>
      <rect x="3" y="5" width="18" height="16" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  checkbox: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <path d="m7 12 3 3 7-7" />
    </>
  ),
  url: <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />,
};

const LAYOUT_PATHS: Record<Layout, React.ReactNode> = {
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" />
      <path d="M3 10h18M3 15h18M9 4v16" />
    </>
  ),
  board: (
    <>
      <rect x="3" y="4" width="5" height="16" />
      <rect x="10" y="4" width="5" height="10" />
      <rect x="17" y="4" width="4" height="13" />
    </>
  ),
  calendar: TYPE_PATHS.date,
};

export function TypeIcon({ type }: { type: PropertyType | 'title' }) {
  return (
    <svg className="tb-ico" viewBox="0 0 24 24" aria-hidden="true" {...P}>
      {TYPE_PATHS[type]}
    </svg>
  );
}

export function LayoutIcon({ layout }: { layout: Layout }) {
  return (
    <svg className="tb-ico" viewBox="0 0 24 24" aria-hidden="true" {...P}>
      {LAYOUT_PATHS[layout]}
    </svg>
  );
}

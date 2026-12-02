import type { ReactNode } from 'react';

// One header for every page: a small kicker (workspace, live state or the
// section it belongs to), the title, an optional line under it, and the
// page's controls on the right (day or week steps, "+ New").
export function PageHeader({
  kicker,
  title,
  sub,
  lead,
  actions,
  titleId = 'page-title',
  keepCase = false,
}: {
  kicker?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  lead?: ReactNode; // before the title: an avatar, an icon
  actions?: ReactNode;
  titleId?: string;
  keepCase?: boolean; // names people typed keep their case
}) {
  return (
    <header className="ph">
      <div className="ph-main">
        {kicker && <div className="ph-kicker">{kicker}</div>}
        <div className="ph-row">
          {lead}
          <h1 id={titleId} className={`ph-title${keepCase ? ' keep-case' : ''}`}>{title}</h1>
        </div>
        {sub && <div className="ph-sub">{sub}</div>}
      </div>
      {actions && <div className="ph-actions">{actions}</div>}
    </header>
  );
}

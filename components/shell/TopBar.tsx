import { Suspense } from 'react';
import { Logo } from '@/components/brand/Logo';
import { LangSwitch } from '@/components/shell/LangSwitch';
import { UserMenu } from '@/components/shell/UserMenu';
import { WorkspaceNav } from '@/components/shell/WorkspaceNav';
import { getLocale } from '@/lib/locale';
import type { Viewer } from '@/lib/viewer';

export async function TopBar({ viewer }: { viewer: Viewer }) {
  const locale = await getLocale();
  return (
    <header className="topbar">
      <div className="topbar-in">
        <Logo locale={locale} />
        <Suspense fallback={null}>
          <WorkspaceNav workspaces={viewer.workspaces} locale={locale} />
        </Suspense>
        <div className="topbar-end">
          <LangSwitch initial={locale} />
          <UserMenu name={viewer.name} email={viewer.email} image={viewer.image} isAdmin={viewer.isAdmin} locale={locale} />
        </div>
      </div>
    </header>
  );
}

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Footer } from '@/components/shell/Footer';
import { FeatureTour } from '@/components/tour/FeatureTour';
import { getLocale } from '@/lib/locale';
import { prisma } from '@/lib/prisma';
import { getSidebar } from '@/lib/sidebar';
import { SIDEBAR_COOKIE } from '@/lib/sidebarCookie';
import { getViewer } from '@/lib/viewer';
import { WORKSPACE_COOKIE } from '@/lib/workspaceChoice';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/signin');
  const [locale, prefs, sidebar, jar] = await Promise.all([
    getLocale(),
    prisma.viewerPrefs.findUnique({ where: { email: viewer.email } }),
    getSidebar(viewer),
    cookies(),
  ]);
  const tourId = 'tables-1';
  const hasTeam = viewer.workspaces.length > 0;
  return (
    <Suspense fallback={null}>
      <AppShell
        workspaces={sidebar}
        account={{ name: viewer.name, email: viewer.email, image: viewer.image, isAdmin: viewer.isAdmin }}
        locale={locale}
        collapsed={jar.get(SIDEBAR_COOKIE)?.value === 'closed'}
        remembered={jar.get(WORKSPACE_COOKIE)?.value ?? null}
        baseUrl={(process.env.APP_BASE_URL ?? '').replace(/\/+$/, '')}
      >
        <main id="main" className="page">
          {children}
        </main>
        <Footer />
        {hasTeam && <FeatureTour tourId={tourId} autoStart={prefs?.tourSeen !== tourId} seen={prefs?.tourSeen ?? null} locale={locale} />}
      </AppShell>
    </Suspense>
  );
}

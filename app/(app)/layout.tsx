import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Footer } from '@/components/shell/Footer';
import { PageTabs } from '@/components/shell/PageTabs';
import { FeatureTour } from '@/components/tour/FeatureTour';
import { prisma } from '@/lib/prisma';
import { getLocale } from '@/lib/locale';
import { TopBar } from '@/components/shell/TopBar';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/signin');
  const [locale, prefs] = await Promise.all([getLocale(), prisma.viewerPrefs.findUnique({ where: { email: viewer.email } })]);
  const tourId = 'tables-1';
  const hasTeam = viewer.workspaces.length > 0;
  return (
    <div className="shell">
      <TopBar viewer={viewer} />
      <main id="main" className="page">
        {viewer.workspaces.length > 0 && (
          <Suspense fallback={null}>
            <PageTabs locale={locale} />
          </Suspense>
        )}
        {children}
      </main>
      {hasTeam && (
        <Suspense fallback={null}>
          <FeatureTour tourId={tourId} autoStart={prefs?.tourSeen !== tourId} seen={prefs?.tourSeen ?? null} locale={locale} />
        </Suspense>
      )}
      <Footer />
    </div>
  );
}

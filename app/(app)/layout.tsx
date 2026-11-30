import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Footer } from '@/components/shell/Footer';
import { PageTabs } from '@/components/shell/PageTabs';
import { getLocale } from '@/lib/locale';
import { TopBar } from '@/components/shell/TopBar';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/signin');
  const locale = await getLocale();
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
      <Footer />
    </div>
  );
}

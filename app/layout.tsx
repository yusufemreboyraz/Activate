import type { Metadata, Viewport } from 'next';
import { Manrope, Syne } from 'next/font/google';
import { getI18n } from '@/lib/locale';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';

const syne = Syne({ subsets: ['latin', 'latin-ext'], variable: '--font-syne', display: 'swap' });
const manrope = Manrope({ subsets: ['latin', 'latin-ext'], variable: '--font-manrope', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: 'Activate', template: '%s · Activate' },
    description: t.meta.description,
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = { themeColor: '#f1eee4' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale} className={`${syne.variable} ${manrope.variable}`}>
      <body>
        <a className="skip" href="#main">{t.skip}</a>
        {children}
      </body>
    </html>
  );
}

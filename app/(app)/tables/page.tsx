import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/shell/PageHeader';
import { NewTable, TableCardMenu } from '@/components/tables/TableList';
import { getI18n } from '@/lib/locale';
import { listTables } from '@/lib/tablesData';
import { dateStringInZone } from '@/lib/time';
import { getViewer, openWorkspace } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ w?: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.tables.title };
}

export default async function TablesPage({ searchParams }: Props) {
  const viewer = (await getViewer())!;
  const params = await searchParams;
  const { locale, t, f } = await getI18n();
  const tt = t.tables;
  const wsId = await openWorkspace(viewer, '/tables', params);
  if (!wsId) redirect('/');
  const tables = await listTables(wsId);
  const today = dateStringInZone(new Date());
  const edited = (iso: string) => {
    const d = new Date(iso);
    const day = dateStringInZone(d);
    return day === today ? f.clock(d) : f.dayMonth(day);
  };

  return (
    <>
    <PageHeader
      kicker={<span className="keep-case">{viewer.workspaces.find((w) => w.id === wsId)?.name}</span>}
      title={tt.title}
      titleId="tables-title"
      sub={tt.lede}
      actions={<NewTable workspaceId={wsId} locale={locale} />}
    />
    <section className="block tb-list" aria-labelledby="tables-title">
      {tables.length === 0 ? (
        <div className="tb-list-empty">
          <h2 className="h3">{tt.emptyTitle}</h2>
          <p>{tt.emptyBody}</p>
          <NewTable workspaceId={wsId} locale={locale} inline />
        </div>
      ) : (
        <ul className="tb-cards">
          {tables.map((tb) => (
            <li key={tb.id} className="tb-tcard">
              <Link className="tb-tcard-link" href={`/tables/${tb.id}?w=${encodeURIComponent(wsId)}`}>
                <span className="tb-tcard-icon" aria-hidden="true">{tb.icon || '📄'}</span>
                <span className="tb-tcard-name">{tb.name}</span>
                {tb.description && <span className="tb-tcard-desc">{tb.description}</span>}
                <span className="tb-tcard-meta">
                  <span className="num">{tt.rows(tb.rows)}</span>
                  <span>{tt.edited(tb.editedBy, edited(tb.editedAt))}</span>
                </span>
              </Link>
              {(viewer.isAdmin || tb.createdBy === viewer.email) && <TableCardMenu tableId={tb.id} name={tb.name} locale={locale} />}
            </li>
          ))}
        </ul>
      )}
    </section>
    </>
  );
}

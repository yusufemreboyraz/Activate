import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { TableApp } from '@/components/tables/TableApp';
import { getI18n } from '@/lib/locale';
import { viewerUserId } from '@/lib/officeHoursData';
import { loadTable, members } from '@/lib/tablesData';
import { dateStringInZone } from '@/lib/time';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ w?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const viewer = await getViewer();
  const { t } = await getI18n();
  const table = viewer ? await loadTable(viewer, (await params).id) : null;
  return { title: table?.name ?? t.tables.title };
}

export default async function TablePage({ params, searchParams }: Props) {
  const viewer = (await getViewer())!;
  const { id } = await params;
  const { w } = await searchParams;
  const { locale } = await getI18n();
  const table = await loadTable(viewer, id);
  if (!table) notFound();
  // Keep the workspace in the URL, so the tabs and switcher stay on it.
  if (w !== table.workspaceId) redirect(`/tables/${id}?w=${encodeURIComponent(table.workspaceId)}`);
  const [people, me] = await Promise.all([members(table.workspaceId), viewerUserId(viewer.email, table.workspaceId)]);
  return <TableApp key={table.id} initial={table} members={people} me={me} today={dateStringInZone(new Date())} locale={locale} />;
}

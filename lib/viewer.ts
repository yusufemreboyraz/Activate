// The signed-in person and the workspaces they may see. Server-only.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { isAdminEmail } from '@/auth.config';
import { accessibleWorkspaceIds } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { addressWithWorkspace, chooseWorkspace, WORKSPACE_COOKIE } from '@/lib/workspaceChoice';

export interface Viewer {
  email: string;
  name: string;
  image: string | null;
  isAdmin: boolean;
  workspaces: { id: string; name: string; members: number }[];
}

export async function getViewer(): Promise<Viewer | null> {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;
  const ids = await accessibleWorkspaceIds(email);
  const rows = ids.length
    ? await prisma.workspace.findMany({
        where: { id: { in: ids }, status: 'active' },
        select: { id: true, name: true, _count: { select: { userStatuses: { where: { isMember: true } } } } },
        orderBy: { name: 'asc' },
      })
    : [];
  return {
    email,
    name: session?.user?.name || email,
    image: session?.user?.image ?? null,
    isAdmin: isAdminEmail(email),
    workspaces: rows.map((w) => ({ id: w.id, name: w.name, members: w._count.userStatuses })),
  };
}

export async function pickWorkspace(viewer: Viewer, requested: string | undefined): Promise<string | null> {
  return chooseWorkspace(viewer.workspaces, requested, (await cookies()).get(WORKSPACE_COOKIE)?.value);
}

// For a page that lives in one workspace: picks it, and when the address does
// not name it, moves to the address that does. The sidebar reads the address,
// so the page, the sidebar and the Back button then agree.
export async function openWorkspace(viewer: Viewer, path: string, params: { w?: string; [key: string]: string | undefined }): Promise<string | null> {
  const id = await pickWorkspace(viewer, params.w);
  const address = id && addressWithWorkspace(path, params, id, viewer.workspaces.length);
  if (address) redirect(address);
  return id;
}

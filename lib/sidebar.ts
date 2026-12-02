// What the sidebar shows for each workspace the viewer can see: its tables,
// its people with their live presence, the viewer's own Slack id, and whether
// the workspace still needs reconnecting. Server-only (Prisma).
import { prisma } from '@/lib/prisma';
import { reconnectState, type ReconnectState } from '@/lib/reconnect';
import type { Viewer } from '@/lib/viewer';

export interface SidebarPerson {
  id: string;
  name: string;
  active: boolean;
  guest: boolean;
}

export interface SidebarWorkspace {
  id: string;
  name: string;
  members: number;
  me: string | null;
  tables: { id: string; name: string; icon: string | null }[];
  people: SidebarPerson[];
  reconnect: ReconnectState;
}

// Active first, then by name: the same order as the Today page.
export const byPresence = (a: SidebarPerson, b: SidebarPerson) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'tr');

export async function sidebarPeople(workspaceId: string): Promise<SidebarPerson[]> {
  const rows = await prisma.userStatus.findMany({
    where: { workspaceId, isMember: true },
    select: { userId: true, name: true, realName: true, displayName: true, presence: true, isGuest: true },
  });
  return rows
    .map((r) => ({ id: r.userId, name: r.realName || r.displayName || r.name, active: r.presence === 'active', guest: r.isGuest }))
    .sort(byPresence);
}

export async function getSidebar(viewer: Viewer): Promise<SidebarWorkspace[]> {
  const email = viewer.email.toLowerCase();
  return Promise.all(
    viewer.workspaces.map(async (w) => {
      const [tables, people, me, reconnect] = await Promise.all([
        prisma.taskTable.findMany({
          where: { workspaceId: w.id, deletedAt: null },
          orderBy: { position: 'asc' },
          select: { id: true, name: true, icon: true },
        }),
        sidebarPeople(w.id),
        prisma.userStatus.findFirst({ where: { workspaceId: w.id, email, isMember: true }, select: { userId: true } }),
        reconnectState(w.id, email),
      ]);
      return { id: w.id, name: w.name, members: w.members, me: me?.userId ?? null, tables, people, reconnect };
    })
  );
}

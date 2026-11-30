// Which connected workspaces still run on an older Slack install (missing a
// bot scope Activate now asks for), and who may reconnect them. Server-only.
//
// Reconnecting refreshes the bot token of a workspace that is already
// connected. Besides app admins (ADMIN_EMAILS), the workspace's own Slack
// admins and owners may do it: they are the people Slack lets approve the new
// permission anyway, and it cannot attach a new workspace.
import { isAdminEmail } from '@/auth.config';
import { prisma } from '@/lib/prisma';
import { SLACK_BOT_SCOPES } from '@/lib/slackConfig';

export function missingScopes(granted: string | null | undefined): string[] {
  const have = new Set((granted ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  return SLACK_BOT_SCOPES.filter((s) => !have.has(s));
}

export async function canReconnect(email: string | null | undefined, workspaceId: string): Promise<boolean> {
  if (!email) return false;
  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { status: true } });
  if (!ws || ws.status !== 'active') return false;
  if (isAdminEmail(email)) return true;
  const me = await prisma.userStatus.findFirst({
    where: { workspaceId, email: email.toLowerCase(), isMember: true, isGuest: false, isSlackAdmin: true },
    select: { userId: true },
  });
  return Boolean(me);
}

export interface ReconnectState {
  needed: boolean;
  canReconnect: boolean;
  admins: string[]; // names of the workspace's Slack admins and owners
}

export async function reconnectState(workspaceId: string, email: string): Promise<ReconnectState> {
  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { scopes: true, status: true } });
  if (!ws || ws.status !== 'active' || missingScopes(ws.scopes).length === 0) return { needed: false, canReconnect: false, admins: [] };
  const [admins, can] = await Promise.all([
    prisma.userStatus.findMany({
      where: { workspaceId, isMember: true, isGuest: false, isSlackAdmin: true },
      select: { realName: true, name: true },
      orderBy: { name: 'asc' },
    }),
    canReconnect(email, workspaceId),
  ]);
  return { needed: true, canReconnect: can, admins: admins.map((a) => a.realName || a.name) };
}

// Which workspace a page opens on when its address does not say. Shared by
// server and client code, so no Prisma or next/headers here.
//
// The last workspace a person looked at is kept in a cookie. Without it they
// always landed on the first one by name, even if they work in another.
export const WORKSPACE_COOKIE = 'activate-workspace';

// The one in the address, else the remembered one, else the first. An id the
// person cannot see (left the workspace, another account) is skipped.
export function chooseWorkspace(workspaces: { id: string }[], requested?: string | null, remembered?: string | null): string | null {
  const open = (id: string | null | undefined) => (id ? workspaces.find((w) => w.id === id)?.id : undefined);
  return open(requested) ?? open(remembered) ?? workspaces[0]?.id ?? null;
}

// The address that names the workspace, or null when the current one is
// already clear. With one workspace there is nothing to tell apart.
export function addressWithWorkspace(
  path: string,
  params: Record<string, string | string[] | undefined>,
  workspaceId: string,
  workspaceCount: number,
): string | null {
  if (workspaceCount < 2 || params.w === workspaceId) return null;
  const q = new URLSearchParams({ w: workspaceId });
  for (const [key, value] of Object.entries(params)) {
    if (key === 'w' || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) q.append(key, v);
  }
  return `${path}?${q}`;
}

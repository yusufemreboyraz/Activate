'use server';

import { redirect, unstable_rethrow } from 'next/navigation';
import { signIn, signOut } from '@/auth';
import { prisma } from '@/lib/prisma';
import { sidebarPeople } from '@/lib/sidebar';
import { getViewer } from '@/lib/viewer';

export async function signInWithSlack(formData: FormData) {
  const next = String(formData.get('next') ?? '/');
  // Only same-site paths: never redirect to another origin after sign-in.
  const redirectTo = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  await signIn('slack', { redirectTo });
}

// Opening a /activate link only shows a button; signing in happens on this POST,
// so link previews and prefetchers cannot use up the one-time token.
export async function signInWithLink(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  try {
    await signIn('slack-link', { token, redirectTo: '/' });
  } catch (err) {
    unstable_rethrow(err); // signIn succeeds by throwing a redirect
    redirect('/signin?error=LinkExpired');
  }
}

// The feature tour was finished or skipped: do not offer it again by itself.
export async function markTourSeen(tourId: string) {
  const viewer = await getViewer();
  if (!viewer || !/^[a-z0-9-]{1,40}$/.test(tourId)) return;
  await prisma.viewerPrefs.upsert({ where: { email: viewer.email }, create: { email: viewer.email, tourSeen: tourId }, update: { tourSeen: tourId } });
}

export async function signOutAction() {
  await signOut({ redirectTo: '/signin' });
}

// Live presence for the sidebar's team list, between page renders.
export async function presenceAction(workspaceId: string) {
  const viewer = await getViewer();
  if (!viewer || !viewer.workspaces.some((w) => w.id === workspaceId)) return null;
  return sidebarPeople(workspaceId);
}

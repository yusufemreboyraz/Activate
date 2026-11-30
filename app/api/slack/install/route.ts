import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';
import { requireAdmin, requireUser } from '@/auth';
import { canReconnect } from '@/lib/reconnect';
import { OAUTH_STATE_COOKIE, RECONNECT_COOKIE, SLACK_BOT_SCOPES, slackRedirectUri } from '@/lib/slackConfig';

// Starts the "Add to Slack" flow. App admins may connect any workspace; with
// ?team=<id>, a Slack admin of that already-connected workspace may reconnect
// it (to grant scopes added since). The random state is bound to the browser
// by a short-lived cookie and checked in the callback.
export async function GET(request: NextRequest) {
  const team = request.nextUrl.searchParams.get('team');
  if (team) {
    const user = await requireUser();
    if (user instanceof Response) return user;
    if (!(await canReconnect(user.email, team))) return Response.json({ error: 'Forbidden' }, { status: 403 });
  } else {
    const denied = await requireAdmin();
    if (denied) return denied;
  }

  const clientId = process.env.SLACK_CLIENT_ID;
  if (!clientId) return NextResponse.json({ error: 'SLACK_CLIENT_ID is not set' }, { status: 500 });

  const state = crypto.randomBytes(32).toString('hex');
  const url = new URL('https://slack.com/oauth/v2/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('scope', SLACK_BOT_SCOPES.join(','));
  url.searchParams.set('redirect_uri', slackRedirectUri());
  url.searchParams.set('state', state);
  if (team) url.searchParams.set('team', team);

  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth/slack',
    maxAge: 10 * 60,
  });
  if (team) {
    response.cookies.set(RECONNECT_COOKIE, team, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/auth/slack',
      maxAge: 10 * 60,
    });
  }
  return response;
}

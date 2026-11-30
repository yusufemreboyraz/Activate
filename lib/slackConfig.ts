// Slack OAuth settings shared by the install and callback routes.
// users:read.email lets dashboard access follow workspace membership (lib/access.ts).
// chat:write posts office hour excuses to a channel and reminders as DMs.
export const SLACK_BOT_SCOPES = ['users:read', 'users:read.email', 'commands', 'chat:write'];
export const OAUTH_STATE_COOKIE = 'activate_slack_oauth_state';
// Set when a workspace's own Slack admin starts a reconnect; the callback only
// accepts that same team.
export const RECONNECT_COOKIE = 'activate_slack_reconnect';

export function baseUrl(): string {
  const url = process.env.APP_BASE_URL;
  if (!url) throw new Error('APP_BASE_URL is not set');
  return url.replace(/\/+$/, '');
}

export const slackRedirectUri = () => `${baseUrl()}/api/auth/slack/callback`;

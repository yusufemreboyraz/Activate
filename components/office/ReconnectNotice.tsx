import { CopyButton } from '@/components/office/CopyButton';
import { messages, type Locale } from '@/lib/i18n';
import type { ReconnectState } from '@/lib/reconnect';

// Shown while a workspace still runs on an older Slack install. Its Slack
// admins (and app admins) get the one-click reconnect; everyone else learns
// who can do it and gets a message ready to send them.
export function ReconnectNotice({ state, workspaceId, locale }: { state: ReconnectState; workspaceId: string; locale: Locale }) {
  if (!state.needed) return null;
  const t = messages(locale).reconnect;
  if (state.canReconnect) {
    return (
      <aside className="notice is-admin" aria-labelledby="reconnect-title">
        <p className="notice-kicker" id="reconnect-title">{t.title}</p>
        <p>{t.admin}</p>
        <div className="notice-actions">
          <a className="btn btn-pop" href={`/api/slack/install?team=${encodeURIComponent(workspaceId)}`}>{t.adminButton}</a>
        </div>
      </aside>
    );
  }
  const base = (process.env.APP_BASE_URL ?? '').replace(/\/+$/, '');
  const link = `${base}/office-hours?w=${encodeURIComponent(workspaceId)}`;
  return (
    <aside className="notice" aria-labelledby="reconnect-title">
      <p className="notice-kicker" id="reconnect-title">{t.title}</p>
      <p>{t.member(state.admins.join(', '))}</p>
      <div className="notice-actions">
        <CopyButton text={t.message(link)} label={t.copy} done={t.copied} />
      </div>
    </aside>
  );
}

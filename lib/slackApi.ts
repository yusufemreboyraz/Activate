// The few Slack Web API calls office hours need, behind a small interface so
// tests can swap in a fake (vi.mock('@/lib/slackApi')). Server-only.
import { WebClient } from '@slack/web-api';
import { prisma } from '@/lib/prisma';
import { decryptToken } from '@/lib/tokenCrypto';

// Slack Block Kit objects; kept loose on purpose.
export type SlackBlock = Record<string, unknown>;
export type SlackView = Record<string, unknown>;

export interface PostResult {
  ok: boolean;
  ts?: string;
  error?: string; // Slack's error code, e.g. not_in_channel, missing_scope
}

export interface SlackOfficeApi {
  openView(triggerId: string, view: SlackView): Promise<PostResult>;
  // Replaces an open modal; `hash` makes Slack refuse it if the modal changed meanwhile.
  updateView(viewId: string, hash: string | undefined, view: SlackView): Promise<PostResult>;
  postMessage(channel: string, text: string, blocks?: SlackBlock[]): Promise<PostResult>;
  updateMessage(channel: string, ts: string, text: string, blocks?: SlackBlock[]): Promise<PostResult>;
}

const slackError = (err: unknown): string =>
  (err as { data?: { error?: string } })?.data?.error ?? (err instanceof Error ? err.message : String(err));

export function createSlackOfficeApi(botToken: string): SlackOfficeApi {
  const client = new WebClient(botToken, { retryConfig: { retries: 2 } });
  return {
    async openView(triggerId, view) {
      try {
        await client.views.open({ trigger_id: triggerId, view: view as never });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: slackError(err) };
      }
    },
    async updateView(viewId, hash, view) {
      try {
        await client.views.update({ view_id: viewId, ...(hash ? { hash } : {}), view: view as never });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: slackError(err) };
      }
    },
    async postMessage(channel, text, blocks) {
      try {
        const res = await client.chat.postMessage({ channel, text, blocks: blocks as never, unfurl_links: false });
        return { ok: true, ts: res.ts };
      } catch (err) {
        return { ok: false, error: slackError(err) };
      }
    },
    async updateMessage(channel, ts, text, blocks) {
      try {
        await client.chat.update({ channel, ts, text, blocks: blocks as never });
        return { ok: true, ts };
      } catch (err) {
        return { ok: false, error: slackError(err) };
      }
    },
  };
}

// The API for one connected workspace, or null if it is not connected.
export async function slackApiFor(workspaceId: string): Promise<SlackOfficeApi | null> {
  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { botToken: true, status: true } });
  if (!ws || ws.status !== 'active') return null;
  return createSlackOfficeApi(decryptToken(ws.botToken));
}

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifySlackSignature } from '@/lib/slackSignature';
import { getPersonDay } from '@/lib/dashboard';
import { createLoginLink } from '@/lib/loginLink';
import { durationTr } from '@/lib/format';
import { dateStringInZone } from '@/lib/time';
import { isAdminEmail } from '@/auth.config';
import { formatRange } from '@/lib/officeHours';
import { messages } from '@/lib/i18n';
import { slackApiFor } from '@/lib/slackApi';
import { missingScopes } from '@/lib/reconnect';
import { EXCUSE_ACTION, EXCUSE_CALLBACK, EXCUSE_RANGE_ACTIONS, later, openExcuseModal, refreshExcuseView, submitExcuseView } from '@/lib/slackOfficeHours';

export const dynamic = 'force-dynamic';

const ephemeral = (text: string) => NextResponse.json({ response_type: 'ephemeral', text });
const empty = () => new Response(null, { status: 200 });

const HELP = [
  '*/activate* · bugünkü ve bu haftaki süren, ofis saatlerin ve Activate’e giriş bağlantısı',
  '*/activate mazeret* [metin] · yapamayacağın ofis saatleri için mazeret yaz (birden fazla saat seçebilirsin)',
  '*/activate kanal* · (admin) mazeretler bu kanala yazılsın',
].join('\n');

const SLACK_ERRORS: Record<string, string> = {
  not_in_channel: 'Activate bu kanalda değil. Önce `/invite @Activate` yaz, sonra tekrar dene.',
  channel_not_found: 'Activate bu kanalı göremiyor. Özel bir kanalsa önce `/invite @Activate` yaz.',
  missing_scope: 'Activate’in Slack’e mesaj yazma izni yok. Bir admin, kullanıcı menüsündeki “Slack workspace bağla” ile workspace’i yeniden bağlamalı.',
  not_connected: 'Bu Slack workspace’i henüz Activate’e bağlı değil.',
};
const slackErrorText = (code: string) => SLACK_ERRORS[code] ?? `Slack bir hata döndürdü (${code}). Biraz sonra tekrar dener misin?`;

interface InteractionPayload {
  type?: string;
  trigger_id?: string;
  user?: { id?: string; team_id?: string };
  team?: { id?: string };
  actions?: { action_id?: string; value?: string; selected_option?: { value?: string } | null; selected_date?: string | null }[];
  view?: { id?: string; hash?: string; callback_id?: string; private_metadata?: string; state?: { values?: never } };
}

// Buttons and modals (Slack "interactivity"): the "Mazeret yaz" button opens
// the excuse modal, picking a date range redraws it, and submitting it saves
// the excuse.
async function interaction(payload: InteractionPayload): Promise<Response> {
  if (payload.type === 'view_submission' && payload.view?.callback_id === EXCUSE_CALLBACK) {
    return NextResponse.json(await submitExcuseView(payload));
  }
  if (payload.type === 'block_actions' && payload.view?.callback_id === EXCUSE_CALLBACK && payload.actions?.some((a) => EXCUSE_RANGE_ACTIONS.includes(a.action_id ?? ''))) {
    // A new date range in the open modal: answer at once, redraw it after.
    later(async () => {
      const error = await refreshExcuseView(payload);
      if (error) console.error(`excuse modal update failed: ${error}`);
    });
    return empty();
  }
  if (payload.type === 'block_actions') {
    const action = payload.actions?.find((a) => a.action_id === EXCUSE_ACTION);
    const teamId = payload.team?.id ?? payload.user?.team_id;
    if (action && teamId && payload.user?.id && payload.trigger_id) {
      const error = await openExcuseModal({ teamId, userId: payload.user.id, triggerId: payload.trigger_id, preselect: action.value || null });
      if (error) console.error(`excuse modal from a button failed: ${error}`);
    }
  }
  return empty();
}

// Slack slash commands, interactivity and Events API URL verification. Every
// request must carry a valid Slack signature.
export async function POST(request: Request) {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) {
    console.error('SLACK_SIGNING_SECRET is not set');
    return new Response('Server misconfigured', { status: 500 });
  }

  const rawBody = await request.text();
  const valid = verifySlackSignature({
    signingSecret,
    signature: request.headers.get('x-slack-signature'),
    timestamp: request.headers.get('x-slack-request-timestamp'),
    rawBody,
  });
  if (!valid) return new Response('Invalid signature', { status: 401 });

  if (request.headers.get('content-type')?.includes('application/json')) {
    try {
      const json = JSON.parse(rawBody);
      if (json?.type === 'url_verification' && typeof json.challenge === 'string') {
        return NextResponse.json({ challenge: json.challenge });
      }
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    return new Response(null, { status: 200 });
  }

  const form = new URLSearchParams(rawBody);
  const payload = form.get('payload');
  if (payload) {
    try {
      return await interaction(JSON.parse(payload) as InteractionPayload);
    } catch (err) {
      console.error('Slack interaction failed:', err);
      return new Response('Bad request', { status: 400 });
    }
  }

  const command = form.get('command');
  const teamId = form.get('team_id');
  const userId = form.get('user_id');

  if (command !== '/activate') {
    return ephemeral(`Bilinmeyen komut: ${command ?? '-'}`);
  }
  if (!teamId || !userId) return ephemeral('Slack isteği eksik geldi, tekrar dener misin?');

  const workspace = await prisma.workspace.findUnique({ where: { id: teamId }, select: { status: true, scopes: true } });
  if (!workspace || workspace.status !== 'active') {
    return ephemeral('Bu Slack workspace’i henüz Activate’e bağlı değil.');
  }

  const [sub = '', ...rest] = (form.get('text') ?? '').trim().split(/\s+/);
  const word = sub.toLocaleLowerCase('tr-TR');

  if (word === 'yardım' || word === 'yardim' || word === 'help') return ephemeral(HELP);

  if (word === 'mazeret' || word === 'excuse') {
    const triggerId = form.get('trigger_id');
    if (!triggerId) return ephemeral('Slack isteği eksik geldi, tekrar dener misin?');
    const error = await openExcuseModal({ teamId, userId, triggerId, reason: rest.join(' ') });
    return error ? ephemeral(slackErrorText(error)) : empty();
  }

  if (word === 'kanal' || word === 'channel') {
    const me = await prisma.userStatus.findUnique({ where: { userId }, select: { email: true, workspaceId: true } });
    if (!me || me.workspaceId !== teamId || !isAdminEmail(me.email)) return ephemeral('Mazeret kanalını yalnızca Activate adminleri seçebilir.');
    const channelId = form.get('channel_id');
    const api = await slackApiFor(teamId);
    if (!channelId || !api) return ephemeral(slackErrorText('not_connected'));
    const res = await api.postMessage(channelId, 'Activate ofis saati mazeretleri artık bu kanala yazılacak.');
    if (!res.ok) return ephemeral(slackErrorText(res.error ?? 'unknown'));
    await prisma.workspace.update({ where: { id: teamId }, data: { excuseChannelId: channelId } });
    return ephemeral('Tamam: ofis saati mazeretleri bu kanala yazılacak.');
  }

  if (word) return ephemeral(`Bu komutu tanımıyorum: “${sub}”.\n${HELP}`);

  const now = new Date();
  const today = dateStringInZone(now);
  const [day, status] = await Promise.all([
    getPersonDay(userId, teamId, today, now),
    prisma.userStatus.findUnique({ where: { userId }, select: { email: true, isGuest: true, isMember: true, workspaceId: true } }),
  ]);

  if (!day || !status || status.workspaceId !== teamId) {
    return ephemeral('Henüz senin için kayıt yok. Activate seni 2 dakika içinde görmeye başlar.');
  }

  const statusWord = messages('tr').office.status;
  const office = day.office.day.blocks;
  const summary = [
    `*Bugün* ${durationTr(day.totalMs)} · ${day.sessions.length} aktif aralık`,
    `*Bu hafta* ${durationTr(day.weekTotalMs)}`,
    ...(office.length
      ? [`*Ofis saatleri* ${office.map((b) => `${formatRange(b)} ${statusWord[b.status]}${b.status === 'partial' ? ` %${Math.round(b.ratio * 100)}` : ''}`).join(' · ')}`]
      : []),
  ].join('\n');
  const excuseButton = { type: 'button', action_id: EXCUSE_ACTION, text: { type: 'plain_text', text: 'Mazeret yaz' }, value: '' };
  const hasPlan = office.length > 0 || day.office.plan.length > 0;
  let fine = 'Slack’te aktif göründüğün süre; 2 dakikada bir okunur, çalışma süresi değildir.';
  // Still on an older install: say who can turn the Slack features on.
  if (missingScopes(workspace.scopes).length > 0) {
    const admins = await prisma.userStatus.findMany({ where: { workspaceId: teamId, isMember: true, isGuest: false, isSlackAdmin: true }, select: { userId: true } });
    const who = admins.length ? admins.map((a) => `<@${a.userId}>`).join(', ') : 'bir Slack admini';
    const link = process.env.APP_BASE_URL ? ` ${process.env.APP_BASE_URL.replace(/\/+$/, '')}/office-hours?w=${teamId}` : '';
    fine = `Activate güncellendi: mazeret kanalı ve hatırlatmalar için bu workspace’in bir kez yeniden bağlanması gerekiyor (${who}, Activate’teki “Workspace’i yeniden bağla”${link}). ${fine}`;
  }

  // A one-time sign-in link, so the dashboard opens on a phone without a
  // Slack web login. Guests and people without a synced email get none.
  const base = process.env.APP_BASE_URL?.replace(/\/+$/, '');
  if (!base || !status.email || status.isGuest || !status.isMember) {
    if (!hasPlan) return ephemeral(`${summary}\n_${fine}_`);
    return NextResponse.json({
      response_type: 'ephemeral',
      text: summary,
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: summary } },
        { type: 'actions', elements: [excuseButton] },
        { type: 'context', elements: [{ type: 'mrkdwn', text: fine }] },
      ],
    });
  }
  const token = await createLoginLink(status.email, userId, now);
  const url = `${base}/signin/link?t=${token}`;

  return NextResponse.json({
    response_type: 'ephemeral',
    text: `${summary}\nActivate’e gir: ${url}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: summary } },
      {
        type: 'actions',
        elements: [
          { type: 'button', action_id: 'open_activate', style: 'primary', text: { type: 'plain_text', text: 'Activate’e gir' }, url },
          ...(hasPlan ? [excuseButton] : []),
        ],
      },
      { type: 'context', elements: [{ type: 'mrkdwn', text: `Bağlantı yalnızca sana görünür, 10 dakika geçerli ve tek kullanımlık. ${fine}` }] },
    ],
  });
}

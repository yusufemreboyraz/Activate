// Fills a LOCAL database with two example workspaces, fifteen people and 90 days
// of believable Slack activity, including people active right now, so every
// screen and state can be looked at without a Slack installation.
//
//   DATABASE_URL=postgresql://postgres:postgres@localhost:54329/activate_dev pnpm db:seed
//
// SEED_VIEWER_EMAIL (optional) is added as a member of both workspaces so a
// local session with that email can see them.
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../lib/generated/prisma/client';

const url = process.env.DATABASE_URL ?? '';
const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
if (!['localhost', '127.0.0.1'].includes(host)) {
  throw new Error(`Refusing to seed non-local database host "${host}"`);
}

const prisma = new PrismaClient({ adapter: new PrismaPg(new Pool({ connectionString: url })) });

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const TZ_OFFSET_MIN = 180; // Europe/Istanbul, no DST

// Deterministic randomness, so screenshots are comparable between runs.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

function localMidnight(daysAgo: number): number {
  const now = Date.now();
  const localNow = now + TZ_OFFSET_MIN * MIN;
  const localMidnightUtc = Math.floor(localNow / DAY) * DAY - TZ_OFFSET_MIN * MIN;
  return localMidnightUtc - daysAgo * DAY;
}

type Person = { id: string; name: string; email: string; rhythm: 'early' | 'normal' | 'late' | 'light'; guest?: boolean };

const WORKSPACES: { id: string; name: string; people: Person[] }[] = [
  {
    id: 'T_DEV_NORTHWIND',
    name: 'Northwind Labs',
    people: [
      { id: 'U_DEV_AYSE', name: 'Maya Chen', email: 'maya@example.com', rhythm: 'early' },
      { id: 'U_DEV_MERT', name: 'Leo Grant', email: 'leo@example.com', rhythm: 'normal' },
      { id: 'U_DEV_DENIZ', name: 'Sam Rivera', email: 'sam@example.com', rhythm: 'late' },
      { id: 'U_DEV_CAN', name: 'Noah Patel', email: 'noah@example.com', rhythm: 'light' },
      { id: 'U_DEV_IREM', name: 'Iris Novak', email: 'iris@example.com', rhythm: 'normal' },
      { id: 'U_DEV_ONUR', name: 'Omar Haddad', email: 'omar@example.com', rhythm: 'late', guest: true },
    ],
  },
  {
    id: 'T_DEV_ACME',
    name: 'Acme Studio',
    people: [
      { id: 'U_DEV_ZEYNEP', name: 'Zoe Walker', email: 'zoe@example.com', rhythm: 'normal' },
      { id: 'U_DEV_BURAK', name: 'Ben Carter', email: 'ben@example.com', rhythm: 'late' },
      { id: 'U_DEV_ELIF', name: 'Ella Brooks', email: 'ella@example.com', rhythm: 'early' },
      { id: 'U_DEV_KEREM', name: 'Kai Turner', email: 'kai@example.com', rhythm: 'light' },
      { id: 'U_DEV_SELIN', name: 'Sara Lind', email: 'sara@example.com', rhythm: 'normal' },
      { id: 'U_DEV_EMRE', name: 'Eli Moss', email: 'eli@example.com', rhythm: 'late' },
      { id: 'U_DEV_NAZ', name: 'Nina Ross', email: 'nina@example.com', rhythm: 'normal' },
      { id: 'U_DEV_UMUT', name: 'Hugo Diaz', email: 'hugo@example.com', rhythm: 'light' },
    ],
  },
];

const START: Record<Person['rhythm'], number> = { early: 7.5, normal: 9.2, late: 11, light: 10 };
const LENGTH: Record<Person['rhythm'], number> = { early: 8, normal: 8.5, late: 9, light: 4 };

function sessionsFor(p: Person, daysAgo: number, nowMs: number): { start: number; end: number | null }[] {
  const weekday = new Date(localMidnight(daysAgo) + 12 * 3_600_000).getUTCDay();
  const weekend = weekday === 0 || weekday === 6;
  if (weekend && rand() < 0.75) return [];
  if (!weekend && rand() < 0.07) return []; // a day off
  const midnight = localMidnight(daysAgo);
  let t = midnight + (START[p.rhythm] + (rand() - 0.5) * 1.6) * 3_600_000;
  const stop = t + LENGTH[p.rhythm] * (weekend ? 0.3 : 0.75 + rand() * 0.4) * 3_600_000;
  const out: { start: number; end: number | null }[] = [];
  while (t < stop) {
    const len = (20 + rand() * 140) * MIN;
    const start = t;
    const end = Math.min(t + len, stop);
    if (start >= nowMs) break;
    if (end >= nowMs) { out.push({ start, end: null }); break; }
    out.push({ start, end });
    t = end + (6 + rand() * 50) * MIN;
  }
  return out;
}

// Weekly office hours by rhythm, as [weekday (1 = Monday), from, to] in hours.
const PLANS: Record<Person['rhythm'], [number, number, number][]> = {
  early: [1, 2, 3, 4, 5].flatMap((d) => [[d, 8, 12], [d, 13, 16]] as [number, number, number][]),
  normal: [1, 2, 3, 4, 5].flatMap((d) => [[d, 10, 13], [d, 14, 18]] as [number, number, number][]),
  late: [...[1, 2, 3, 4, 5].flatMap((d) => [[d, 12, 16], [d, 17, 20]] as [number, number, number][]), [6, 11, 13]],
  light: [[2, 10, 14], [4, 10, 14], [6, 10, 12]],
};
const NO_PLAN = ['U_DEV_ONUR', 'U_DEV_UMUT'];

const istanbulDate = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ms));
const weekdayOfDate = (date: string) => ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

async function seedOfficeHours(workspaceId: string, p: Person, nowMs: number) {
  if (NO_PLAN.includes(p.id)) return;
  const plan = PLANS[p.rhythm];
  await prisma.officeHourBlock.createMany({
    data: plan.map(([weekday, from, to]) => ({
      userId: p.id,
      workspaceId,
      weekday,
      startMin: from * 60,
      endMin: to * 60,
      validFrom: istanbulDate(nowMs - 60 * DAY),
    })),
  });
  // Two excuses, so the excused state shows up: one ahead, one just missed.
  const excuse = async (daysFromNow: number, reason: string) => {
    for (let d = daysFromNow; d < daysFromNow + 7; d++) {
      const date = istanbulDate(nowMs + d * DAY);
      const block = plan.find(([wd]) => wd === weekdayOfDate(date));
      if (!block) continue;
      await prisma.officeHourExcuse.create({
        data: { groupId: `seed-${p.id}-${d}`, userId: p.id, workspaceId, date, startMin: block[1] * 60, endMin: block[2] * 60, reason, createdBy: p.email },
      });
      return;
    }
  };
  if (p.id === 'U_DEV_MERT') await excuse(1, 'Dentist appointment');
  if (p.id === 'U_DEV_ELIF') await excuse(1, 'Exam in the morning');
}

// Example team tables: a launch task list in Northwind and a content calendar
// in Acme, with rows around today so the board and calendar have something on.
function isoDay(daysFromNow: number): string {
  return new Date(localMidnight(-daysFromNow) + TZ_OFFSET_MIN * MIN + 12 * 60 * MIN).toISOString().slice(0, 10);
}

async function seedTables() {
  const tasks = await prisma.taskTable.create({
    data: { workspaceId: 'T_DEV_NORTHWIND', name: 'Launch', icon: '🚀', description: 'Everything left before the public beta.', position: 1024, createdBy: 'maya@example.com' },
  });
  const status = await prisma.taskProperty.create({
    data: {
      tableId: tasks.id, name: 'Status', type: 'select', position: 1024,
      options: [{ id: 'todo', name: 'To do', color: 'grey' }, { id: 'doing', name: 'Doing', color: 'blue' }, { id: 'done', name: 'Done', color: 'green', done: true }],
    },
  });
  const owner = await prisma.taskProperty.create({ data: { tableId: tasks.id, name: 'Owner', type: 'person', position: 2048, options: [] } });
  const due = await prisma.taskProperty.create({ data: { tableId: tasks.id, name: 'Due date', type: 'date', position: 3072, options: [] } });
  const criteria = await prisma.taskProperty.create({ data: { tableId: tasks.id, name: 'Done criteria', type: 'text', position: 4096, options: [] } });
  const area = await prisma.taskProperty.create({
    data: {
      tableId: tasks.id, name: 'Area', type: 'multi_select', position: 5120,
      options: [{ id: 'web', name: 'Web', color: 'pink' }, { id: 'api', name: 'API', color: 'purple' }, { id: 'ops', name: 'Ops', color: 'orange' }],
    },
  });
  const taskRows: [string, string, string[], number | null, string, string[], string?][] = [
    ['Pricing page copy', 'doing', ['U_DEV_AYSE'], 1, 'Reviewed by two people', ['web']],
    ['Sign-in with Slack on mobile', 'todo', ['U_DEV_MERT'], 3, 'Works on iOS and Android', ['web', 'api'], '- [x] Repro on iOS\n- [ ] Fix redirect\n- [ ] Test on Android'],
    ['Rate limits for the public API', 'todo', ['U_DEV_DENIZ', 'U_DEV_MERT'], 6, '429 with Retry-After', ['api']],
    ['Status page', 'done', ['U_DEV_IREM'], -2, 'Linked from the footer', ['ops']],
    ['Backup restore drill', 'doing', ['U_DEV_CAN'], 0, 'Restore under 30 minutes', ['ops']],
    ['Launch post', 'todo', ['U_DEV_AYSE'], 9, '', ['web'], '# Outline\n1. Why we built it\n2. What it does\n3. **Pricing**\n\nDraft: https://example.com/draft'],
    ['Onboarding emails', 'todo', [], null, '', []],
  ];
  let pos = 0;
  for (const [title, st, people, d, crit, areas, body] of taskRows) {
    const values: Record<string, unknown> = { [status.id]: st };
    if (people.length) values[owner.id] = people;
    if (d !== null) values[due.id] = isoDay(d);
    if (crit) values[criteria.id] = crit;
    if (areas.length) values[area.id] = areas;
    await prisma.taskRow.create({
      data: { tableId: tasks.id, title, values: values as object, body: body ?? '', position: (pos += 1024), createdBy: 'maya@example.com', updatedBy: 'leo@example.com' },
    });
  }
  // Subtasks under the mobile sign-in task.
  const signIn = await prisma.taskRow.findFirstOrThrow({ where: { tableId: tasks.id, title: 'Sign-in with Slack on mobile' } });
  const subs: [string, string, string[], number][] = [
    ['Repro on iOS', 'done', ['U_DEV_MERT'], -1],
    ['Find the redirect bug', 'done', ['U_DEV_MERT'], 0],
    ['Fix redirect', 'doing', ['U_DEV_DENIZ'], 2],
    ['Test on Android', 'todo', [], 3],
  ];
  for (const [title, st, people, d] of subs) {
    const values: Record<string, unknown> = { [status.id]: st, [due.id]: isoDay(d) };
    if (people.length) values[owner.id] = people;
    await prisma.taskRow.create({
      data: { tableId: tasks.id, parentId: signIn.id, title, values: values as object, position: (pos += 1024), createdBy: 'leo@example.com', updatedBy: 'leo@example.com' },
    });
  }
  await prisma.taskView.createMany({
    data: [
      { tableId: tasks.id, name: 'Table', layout: 'table', position: 1024, config: { sort: [{ prop: due.id, dir: 'asc' }], filters: [], hidden: [], widths: {} } },
      { tableId: tasks.id, name: 'Board', layout: 'board', position: 2048, config: { sort: [], filters: [], hidden: [criteria.id], widths: {}, groupBy: status.id } },
      { tableId: tasks.id, name: 'Calendar', layout: 'calendar', position: 3072, config: { sort: [], filters: [], hidden: [], widths: {}, dateProp: due.id } },
    ],
  });

  const content = await prisma.taskTable.create({
    data: { workspaceId: 'T_DEV_ACME', name: 'Content calendar', icon: '🗓️', position: 1024, createdBy: 'zoe@example.com' },
  });
  const cStatus = await prisma.taskProperty.create({
    data: {
      tableId: content.id, name: 'Status', type: 'select', position: 1024,
      options: [{ id: 'idea', name: 'Idea', color: 'grey' }, { id: 'draft', name: 'Drafting', color: 'yellow' }, { id: 'sched', name: 'Scheduled', color: 'blue' }, { id: 'pub', name: 'Published', color: 'green', done: true }],
    },
  });
  const channel = await prisma.taskProperty.create({
    data: {
      tableId: content.id, name: 'Channel', type: 'multi_select', position: 2048,
      options: [{ id: 'ig', name: 'Instagram', color: 'pink' }, { id: 'x', name: 'X', color: 'grey' }, { id: 'li', name: 'LinkedIn', color: 'blue' }, { id: 'yt', name: 'YouTube', color: 'orange' }],
    },
  });
  const publish = await prisma.taskProperty.create({ data: { tableId: content.id, name: 'Publish date', type: 'date', position: 3072, options: [] } });
  const cOwner = await prisma.taskProperty.create({ data: { tableId: content.id, name: 'Owner', type: 'person', position: 4096, options: [] } });
  const link = await prisma.taskProperty.create({ data: { tableId: content.id, name: 'Link', type: 'url', position: 5120, options: [] } });
  const posts: [string, string, string[], number | null, string, string?][] = [
    ['Workshop recap reel', 'pub', ['ig'], -3, 'U_DEV_ELIF', 'https://example.com/reel'],
    ['Weekly thread: 5 tools we use', 'sched', ['x', 'li'], 1, 'U_DEV_ZEYNEP'],
    ['Student story: first hackathon', 'draft', ['ig', 'yt'], 4, 'U_DEV_NAZ'],
    ['Event announcement', 'sched', ['ig', 'x', 'li'], 7, 'U_DEV_ZEYNEP'],
    ['Behind the scenes', 'idea', ['ig'], null, 'U_DEV_BURAK'],
    ['Newsletter #12', 'draft', ['li'], 11, 'U_DEV_SELIN'],
  ];
  pos = 0;
  for (const [title, st, ch, d, who, url] of posts) {
    const values: Record<string, unknown> = { [cStatus.id]: st, [channel.id]: ch, [cOwner.id]: [who] };
    if (d !== null) values[publish.id] = isoDay(d);
    if (url) values[link.id] = url;
    await prisma.taskRow.create({
      data: { tableId: content.id, title, values: values as object, position: (pos += 1024), createdBy: 'zoe@example.com', updatedBy: 'zoe@example.com' },
    });
  }
  await prisma.taskView.createMany({
    data: [
      { tableId: content.id, name: 'Calendar', layout: 'calendar', position: 1024, config: { sort: [], filters: [], hidden: [], widths: {}, dateProp: publish.id } },
      { tableId: content.id, name: 'Board', layout: 'board', position: 2048, config: { sort: [], filters: [], hidden: [], widths: {}, groupBy: cStatus.id } },
      { tableId: content.id, name: 'Table', layout: 'table', position: 3072, config: { sort: [{ prop: publish.id, dir: 'asc' }], filters: [], hidden: [], widths: {} } },
    ],
  });
}

async function main() {
  const nowMs = Date.now();
  await prisma.$executeRawUnsafe('TRUNCATE TABLE activity_sessions, user_statuses, slack_workspaces, cron_locks, office_hour_blocks, office_hour_excuses, office_hour_reminders, office_hour_prefs, viewer_prefs, task_tables, task_properties, task_rows, task_views RESTART IDENTITY CASCADE');

  const viewer = process.env.SEED_VIEWER_EMAIL?.toLowerCase();

  for (const ws of WORKSPACES) {
    await prisma.workspace.create({ data: { id: ws.id, name: ws.name, botToken: 'enc:v1:dev:dev:dev', status: 'active' } });
    const people = viewer
      ? [...ws.people, { id: `U_DEV_VIEWER_${ws.id.slice(6)}`, name: 'Alex Morgan', email: viewer, rhythm: 'normal' as const }]
      : ws.people;

    for (const p of people) {
      let open: string | null = null;
      let lastEnd: number | null = null;
      // A few people are active right now, so the live states can be seen.
      const activeNow = ['U_DEV_AYSE', 'U_DEV_MERT', 'U_DEV_IREM', 'U_DEV_ZEYNEP', 'U_DEV_BURAK', 'U_DEV_NAZ'].includes(p.id);
      for (let d = 90; d >= 0; d--) {
        const list = sessionsFor(p, d, nowMs).filter((s) => !(activeNow && d === 0 && s.end === null));
        if (activeNow && d === 0) list.push({ start: nowMs - (20 + Math.floor(rand() * 90)) * MIN, end: null });
        if (activeNow && d === 0) for (const s of list) if (s.end !== null && s.end > list[list.length - 1]!.start) s.end = list[list.length - 1]!.start - 5 * MIN;
        for (const s of list.filter((x) => x.end === null || x.end > x.start)) {
          const row = await prisma.activitySession.create({
            data: {
              userId: p.id,
              workspaceId: ws.id,
              startTime: new Date(s.start),
              endTime: s.end ? new Date(s.end) : null,
              lastSeen: new Date(s.end ?? nowMs),
            },
          });
          if (s.end === null) open = row.id; else lastEnd = s.end;
        }
      }
      await prisma.userStatus.create({
        data: {
          userId: p.id,
          workspaceId: ws.id,
          name: p.name,
          realName: p.name,
          displayName: p.name.split(' ')[0],
          email: p.email,
          isGuest: Boolean(p.guest),
          isSlackAdmin: p.id === 'U_DEV_MERT' || p.id === 'U_DEV_ZEYNEP',
          presence: open ? 'active' : 'away',
          activeSessionId: open,
          statusText: p.rhythm === 'light' ? 'Yarı zamanlı' : '',
          statusEmoji: '',
          imageOriginal: '',
          updatedAt: new Date(nowMs - 40_000),
        },
      });
      void lastEnd;
      await seedOfficeHours(ws.id, p, nowMs);
    }
  }
  await seedTables();
  console.log('Seeded', WORKSPACES.map((w) => `${w.name} (${w.people.length})`).join(', '));
}

main().finally(() => prisma.$disconnect());

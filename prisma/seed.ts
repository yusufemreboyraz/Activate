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

async function main() {
  const nowMs = Date.now();
  await prisma.$executeRawUnsafe('TRUNCATE TABLE activity_sessions, user_statuses, slack_workspaces, cron_locks, office_hour_blocks, office_hour_excuses, office_hour_reminders, office_hour_prefs, viewer_prefs RESTART IDENTITY CASCADE');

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
  console.log('Seeded', WORKSPACES.map((w) => `${w.name} (${w.people.length})`).join(', '));
}

main().finally(() => prisma.$disconnect());

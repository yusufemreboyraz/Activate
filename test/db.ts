import { prisma } from '@/lib/prisma';

export async function resetDatabase() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE activity_sessions, user_statuses, slack_workspaces, cron_locks, login_links, office_hour_blocks, office_hour_excuses RESTART IDENTITY CASCADE'
  );
}

export { prisma };

import { prisma } from '@/lib/prisma';

export async function resetDatabase() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE activity_sessions, user_statuses, slack_workspaces, cron_locks, login_links, office_hour_blocks, office_hour_excuses, office_hour_reminders, office_hour_prefs, viewer_prefs, task_tables, task_properties, task_rows, task_views RESTART IDENTITY CASCADE'
  );
}

export { prisma };

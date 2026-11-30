-- AlterTable
ALTER TABLE "office_hour_excuses" ADD COLUMN     "slack_channel" TEXT,
ADD COLUMN     "slack_ts" TEXT;

-- AlterTable
ALTER TABLE "slack_workspaces" ADD COLUMN     "excuse_channel_id" TEXT;

-- CreateTable
CREATE TABLE "office_hour_reminders" (
    "user_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "start_min" INTEGER NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "office_hour_reminders_pkey" PRIMARY KEY ("user_id","date","start_min")
);

-- CreateTable
CREATE TABLE "office_hour_prefs" (
    "user_id" TEXT NOT NULL,
    "remind" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "office_hour_prefs_pkey" PRIMARY KEY ("user_id")
);


-- Same defence in depth as the other tables (see 20261125170000_enable_rls).
ALTER TABLE "office_hour_reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "office_hour_prefs" ENABLE ROW LEVEL SECURITY;

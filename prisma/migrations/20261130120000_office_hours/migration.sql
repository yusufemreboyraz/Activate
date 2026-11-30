-- CreateTable
CREATE TABLE "office_hour_blocks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_min" INTEGER NOT NULL,
    "end_min" INTEGER NOT NULL,
    "valid_from" TEXT NOT NULL,
    "valid_to" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "office_hour_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "office_hour_excuses" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "start_min" INTEGER NOT NULL,
    "end_min" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "office_hour_excuses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "office_hour_blocks_workspace_id_user_id_valid_from_idx" ON "office_hour_blocks"("workspace_id", "user_id", "valid_from");

-- CreateIndex
CREATE INDEX "office_hour_excuses_workspace_id_date_idx" ON "office_hour_excuses"("workspace_id", "date");

-- CreateIndex
CREATE INDEX "office_hour_excuses_user_id_date_idx" ON "office_hour_excuses"("user_id", "date");

-- AddForeignKey
ALTER TABLE "office_hour_blocks" ADD CONSTRAINT "office_hour_blocks_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "slack_workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "office_hour_excuses" ADD CONSTRAINT "office_hour_excuses_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "slack_workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Same defence in depth as the other tables (see 20261125170000_enable_rls).
ALTER TABLE "office_hour_blocks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "office_hour_excuses" ENABLE ROW LEVEL SECURITY;

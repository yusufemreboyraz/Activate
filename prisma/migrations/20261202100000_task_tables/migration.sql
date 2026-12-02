-- CreateTable
CREATE TABLE "task_tables" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "description" TEXT,
    "position" DOUBLE PRECISION NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "task_tables_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "task_properties" (
    "id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "options" JSONB,
    "position" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "task_properties_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "task_rows" (
    "id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "values" JSONB NOT NULL DEFAULT '{}',
    "body" TEXT NOT NULL DEFAULT '',
    "position" DOUBLE PRECISION NOT NULL,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "task_rows_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "task_views" (
    "id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "layout" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "position" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "task_views_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "task_tables_workspace_id_deleted_at_idx" ON "task_tables"("workspace_id", "deleted_at");
-- CreateIndex
CREATE INDEX "task_properties_table_id_idx" ON "task_properties"("table_id");
-- CreateIndex
CREATE INDEX "task_rows_table_id_deleted_at_position_idx" ON "task_rows"("table_id", "deleted_at", "position");
-- CreateIndex
CREATE INDEX "task_views_table_id_idx" ON "task_views"("table_id");
-- AddForeignKey
ALTER TABLE "task_tables" ADD CONSTRAINT "task_tables_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "slack_workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "task_properties" ADD CONSTRAINT "task_properties_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "task_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "task_rows" ADD CONSTRAINT "task_rows_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "task_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "task_views" ADD CONSTRAINT "task_views_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "task_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same defence in depth as the other tables (see 20261125170000_enable_rls).
ALTER TABLE "task_tables" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_properties" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_rows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_views" ENABLE ROW LEVEL SECURITY;

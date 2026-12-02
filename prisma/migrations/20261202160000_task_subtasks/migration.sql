-- AlterTable
ALTER TABLE "task_rows" ADD COLUMN     "parent_id" TEXT;
-- CreateIndex
CREATE INDEX "task_rows_parent_id_idx" ON "task_rows"("parent_id");
-- AddForeignKey
ALTER TABLE "task_rows" ADD CONSTRAINT "task_rows_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "task_rows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

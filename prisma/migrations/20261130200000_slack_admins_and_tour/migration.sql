-- AlterTable
ALTER TABLE "user_statuses" ADD COLUMN     "isSlackAdmin" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "viewer_prefs" (
    "email" TEXT NOT NULL,
    "tour_seen" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "viewer_prefs_pkey" PRIMARY KEY ("email")
);


-- Same defence in depth as the other tables (see 20261125170000_enable_rls).
ALTER TABLE "viewer_prefs" ENABLE ROW LEVEL SECURITY;

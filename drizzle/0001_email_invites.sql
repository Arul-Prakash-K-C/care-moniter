ALTER TABLE "care_circle_member" ADD COLUMN "invited_email_hash" text;--> statement-breakpoint
-- Adding a column never turns RLS off; restated so this migration stands on its own.
ALTER TABLE "care_circle_member" ENABLE ROW LEVEL SECURITY;

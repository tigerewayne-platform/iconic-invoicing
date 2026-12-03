ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "accepted_seen_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "documents" SET "accepted_seen_at" = now() WHERE "accepted_at" IS NOT NULL AND "accepted_seen_at" IS NULL;
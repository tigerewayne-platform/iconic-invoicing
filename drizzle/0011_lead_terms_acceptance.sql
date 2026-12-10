ALTER TABLE "leads" ADD COLUMN "terms_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "terms_version" text DEFAULT '' NOT NULL;
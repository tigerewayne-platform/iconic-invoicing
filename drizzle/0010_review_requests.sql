ALTER TABLE "clients" ADD COLUMN "review_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "review_opt_out" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "review_link" text DEFAULT 'https://g.page/r/Ce0Ju48enKgNEAI/review' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "review_auto_send" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "review_delay_days" integer DEFAULT 1 NOT NULL;
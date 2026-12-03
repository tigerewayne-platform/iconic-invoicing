ALTER TABLE "settings" ADD COLUMN "email_signature" text DEFAULT 'Bookings Team' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "whatsapp" text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE "settings" SET "whatsapp" = '069 352 5115' WHERE "whatsapp" = '';
CREATE TABLE "tents" (
	"id" serial PRIMARY KEY NOT NULL,
	"width" double precision NOT NULL,
	"length" double precision NOT NULL,
	"install_price" integer DEFAULT 0 NOT NULL,
	"hire_price" integer DEFAULT 0 NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "site_visit_origin" text DEFAULT 'Century City, Cape Town' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "site_visit_rate_per_km" integer DEFAULT 1042 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "site_visit_round_trips" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "m2_per_guest_seated" double precision DEFAULT 1.5 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "m2_per_guest_cocktail" double precision DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "tents_size_idx" ON "tents" USING btree ("width","length");--> statement-breakpoint
-- Wayne's tents and installation prices (Dec 2026). Quantity owned defaults to 1 each, change it in the Catalogue.
INSERT INTO "tents" ("width", "length", "install_price") VALUES (6, 7, 80000), (10, 7, 120000), (10, 10, 160000), (10, 15, 240000), (12, 15, 240000) ON CONFLICT DO NOTHING;

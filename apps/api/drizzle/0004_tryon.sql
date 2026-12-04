ALTER TABLE "outfits" ADD COLUMN "try_on_key" text;--> statement-breakpoint
ALTER TABLE "outfits" ADD COLUMN "try_on_status" text DEFAULT 'none' NOT NULL;
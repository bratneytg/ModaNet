ALTER TABLE "garments" ADD COLUMN "original_key" text;--> statement-breakpoint
ALTER TABLE "garments" ADD COLUMN "cutout_status" text DEFAULT 'pending' NOT NULL;
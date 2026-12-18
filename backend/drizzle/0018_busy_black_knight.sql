ALTER TABLE "credential_wallet_items" ADD COLUMN "certificate_number" varchar(64);--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "certificate_title" varchar(80);--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "location_label" varchar(200);--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "date_range_label" varchar(120);--> statement-breakpoint
CREATE UNIQUE INDEX "credential_wallet_items_cert_num_unique" ON "credential_wallet_items" USING btree ("certificate_number");
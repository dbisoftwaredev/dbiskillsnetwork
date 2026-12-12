ALTER TABLE "sponsorships" ADD COLUMN "invoice_number" varchar(50);--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "receipt_number" varchar(50);--> statement-breakpoint
CREATE UNIQUE INDEX "sponsorships_invoice_number_unique" ON "sponsorships" USING btree ("invoice_number");--> statement-breakpoint
CREATE UNIQUE INDEX "sponsorships_receipt_number_unique" ON "sponsorships" USING btree ("receipt_number");
--> statement-breakpoint
UPDATE "sponsorships"
SET "invoice_number" = 'DBI-INV-' || EXTRACT(YEAR FROM "created_at" AT TIME ZONE 'UTC')::integer
  || '-' || upper(replace("id"::text, '-', ''))
WHERE "amount_ngn" > 0;
--> statement-breakpoint
UPDATE "sponsorships"
SET "receipt_number" = 'DBI-RCT-' || EXTRACT(YEAR FROM "confirmed_at" AT TIME ZONE 'UTC')::integer
  || '-' || upper(replace("id"::text, '-', ''))
WHERE "status" IN ('ACTIVE', 'COMPLETED') AND "confirmed_at" IS NOT NULL
  AND NULLIF(btrim("payment_reference"), '') IS NOT NULL AND "invoice_number" IS NOT NULL;

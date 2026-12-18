CREATE TYPE "public"."certificate_status" AS ENUM('DRAFT', 'PENDING', 'ISSUED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "course_certificate_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"course_title" varchar(160) NOT NULL,
	"heading" varchar(80) DEFAULT 'Certificate of Attendance' NOT NULL,
	"body_line" varchar(160) DEFAULT 'has attended and completed the course' NOT NULL,
	"location_label" varchar(200),
	"date_range_label" varchar(120),
	"issue_date" varchar(20),
	"signatory_title" varchar(80) DEFAULT 'President/CEO' NOT NULL,
	"updated_by_admin_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "certificate_template_id" uuid;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "program_id" uuid;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "certificate_status" "certificate_status";--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "recipient_name" varchar(160);--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "issued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "issued_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "cancelled_reason" varchar(300);--> statement-breakpoint
ALTER TABLE "course_certificate_templates" ADD CONSTRAINT "course_certificate_templates_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_certificate_templates" ADD CONSTRAINT "course_certificate_templates_updated_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("updated_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "course_cert_templates_program_unique" ON "course_certificate_templates" USING btree ("program_id");--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD CONSTRAINT "credential_wallet_items_certificate_template_id_course_certificate_templates_id_fk" FOREIGN KEY ("certificate_template_id") REFERENCES "public"."course_certificate_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD CONSTRAINT "credential_wallet_items_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD CONSTRAINT "credential_wallet_items_issued_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("issued_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credential_wallet_items_program_cert_status_idx" ON "credential_wallet_items" USING btree ("program_id","certificate_status");
--> statement-breakpoint
UPDATE "credential_wallet_items"
SET
  "certificate_status" = CASE
    WHEN "rpl_status" = 'APPROVED' THEN 'ISSUED'::"certificate_status"
    WHEN "rpl_status" = 'REVOKED' THEN 'CANCELLED'::"certificate_status"
    ELSE 'PENDING'::"certificate_status"
  END,
  "issued_at" = CASE WHEN "rpl_status" = 'APPROVED' THEN COALESCE("decided_at", "created_at") ELSE NULL END,
  "issued_by_admin_id" = CASE WHEN "rpl_status" = 'APPROVED' THEN "decided_by_admin_id" ELSE NULL END
WHERE "certificate_number" IS NOT NULL AND "certificate_status" IS NULL;

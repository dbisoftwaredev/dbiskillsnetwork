ALTER TYPE "public"."enrollment_status" ADD VALUE 'PENDING_APPROVAL';--> statement-breakpoint
ALTER TYPE "public"."enrollment_status" ADD VALUE 'UNDER_REVIEW';--> statement-breakpoint
ALTER TYPE "public"."enrollment_status" ADD VALUE 'WAITLISTED';--> statement-breakpoint
ALTER TYPE "public"."enrollment_status" ADD VALUE 'REJECTED';--> statement-breakpoint
ALTER TYPE "public"."enrollment_status" ADD VALUE 'WITHDRAWN';--> statement-breakpoint
ALTER TYPE "public"."enrollment_status" ADD VALUE 'CANCELLED';--> statement-breakpoint
ALTER TYPE "public"."rpl_decision" ADD VALUE 'EVIDENCE_REQUIRED';--> statement-breakpoint
ALTER TYPE "public"."rpl_decision" ADD VALUE 'REVOKED';--> statement-breakpoint
CREATE TABLE "talent_profile_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" varchar(24) NOT NULL,
	"title" varchar(160) NOT NULL,
	"organization" varchar(160),
	"description" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workflow_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"resource" varchar(32) NOT NULL,
	"resource_id" uuid NOT NULL,
	"status" varchar(32) NOT NULL,
	"message" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "opportunity_applications_unique";--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "public_visible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "eligibility" varchar(1000);--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "allow_reapplication" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunity_applications" ADD COLUMN "attempt" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunity_applications" ADD COLUMN "response" varchar(1000);--> statement-breakpoint
ALTER TABLE "opportunity_applications" ADD COLUMN "applicant_reply" varchar(1000);--> statement-breakpoint
ALTER TABLE "opportunity_applications" ADD COLUMN "internal_notes" varchar(1000);--> statement-breakpoint
ALTER TABLE "program_cohorts" ADD COLUMN "enrollment_opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "program_cohorts" ADD COLUMN "enrollment_closes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "program_cohorts" ADD COLUMN "eligibility" varchar(1000);--> statement-breakpoint
ALTER TABLE "program_enrollments" ADD COLUMN "decision_reason" varchar(1000);--> statement-breakpoint
ALTER TABLE "program_enrollments" ADD COLUMN "attendance_instructions" varchar(1000);--> statement-breakpoint
ALTER TABLE "program_enrollments" ADD COLUMN "external_link" varchar(500);--> statement-breakpoint
ALTER TABLE "talent_profile_entries" ADD CONSTRAINT "talent_profile_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_notifications" ADD CONSTRAINT "workflow_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "talent_profile_entries_user_idx" ON "talent_profile_entries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "workflow_notifications_user_idx" ON "workflow_notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "opportunity_applications_attempt_unique" ON "opportunity_applications" USING btree ("opportunity_id","user_id","attempt");
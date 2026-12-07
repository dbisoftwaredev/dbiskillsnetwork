CREATE TYPE "public"."category_sector" AS ENUM('TELECOMMS', 'TECH', 'ICT');--> statement-breakpoint
CREATE TYPE "public"."cohort_status" AS ENUM('UPCOMING', 'ACTIVE', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."enrollment_status" AS ENUM('ENROLLED', 'IN_PROGRESS', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."opportunity_type" AS ENUM('JOB', 'INTERNSHIP', 'APPRENTICESHIP', 'SPONSORED_SEAT');--> statement-breakpoint
CREATE TYPE "public"."sponsorship_status" AS ENUM('PLEDGED', 'CONFIRMED_BY_DBI', 'ACTIVE', 'COMPLETED');--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(100) NOT NULL,
	"name" varchar(120) NOT NULL,
	"sector" "category_sector" NOT NULL,
	"description" varchar(500) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"posted_by_user_id" uuid,
	"title" varchar(160) NOT NULL,
	"description" varchar(1500) NOT NULL,
	"type" "opportunity_type" DEFAULT 'JOB' NOT NULL,
	"state" varchar(80),
	"lga" varchar(120),
	"remote" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opportunity_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"disclosure_consent" boolean DEFAULT true NOT NULL,
	"note" varchar(500),
	"status" varchar(32) DEFAULT 'SUBMITTED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opportunity_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"category_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"category_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_cohorts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"title" varchar(160) NOT NULL,
	"status" "cohort_status" DEFAULT 'UPCOMING' NOT NULL,
	"start_date" varchar(20) NOT NULL,
	"end_date" varchar(20),
	"state" varchar(80) NOT NULL,
	"lga" varchar(120) NOT NULL,
	"venue" varchar(200),
	"capacity" smallint DEFAULT 50 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cohort_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"sponsorship_id" uuid,
	"status" "enrollment_status" DEFAULT 'ENROLLED' NOT NULL,
	"age_band" varchar(24),
	"notes" varchar(500),
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(100) NOT NULL,
	"title" varchar(160) NOT NULL,
	"description" varchar(1000) NOT NULL,
	"level" varchar(40) DEFAULT 'FOUNDATION' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sponsorship_programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sponsorship_id" uuid NOT NULL,
	"program_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sponsorships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(100),
	"sponsor_name" varchar(160) NOT NULL,
	"sponsor_type" varchar(32) DEFAULT 'ORGANIZATION' NOT NULL,
	"organization_id" uuid,
	"owner_user_id" uuid,
	"amount_ngn" integer DEFAULT 0 NOT NULL,
	"target_state" varchar(80),
	"target_lga" varchar(120),
	"target_location_label" varchar(160),
	"target_beneficiaries" integer DEFAULT 0 NOT NULL,
	"age_range_label" varchar(40),
	"program_count" smallint DEFAULT 1 NOT NULL,
	"sponsor_visibility_enabled" boolean DEFAULT true NOT NULL,
	"is_showcase" boolean DEFAULT false NOT NULL,
	"status" "sponsorship_status" DEFAULT 'PLEDGED' NOT NULL,
	"payment_reference" varchar(120),
	"confirmed_by_user_id" uuid,
	"confirmed_at" timestamp with time zone,
	"notes" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "state" varchar(80);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "lga" varchar(120);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "age_band" varchar(24);--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_posted_by_user_id_users_id_fk" FOREIGN KEY ("posted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_applications" ADD CONSTRAINT "opportunity_applications_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_applications" ADD CONSTRAINT "opportunity_applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_categories" ADD CONSTRAINT "opportunity_categories_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_categories" ADD CONSTRAINT "opportunity_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_categories" ADD CONSTRAINT "program_categories_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_categories" ADD CONSTRAINT "program_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_cohorts" ADD CONSTRAINT "program_cohorts_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_enrollments" ADD CONSTRAINT "program_enrollments_cohort_id_program_cohorts_id_fk" FOREIGN KEY ("cohort_id") REFERENCES "public"."program_cohorts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_enrollments" ADD CONSTRAINT "program_enrollments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_enrollments" ADD CONSTRAINT "program_enrollments_sponsorship_id_sponsorships_id_fk" FOREIGN KEY ("sponsorship_id") REFERENCES "public"."sponsorships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsorship_programs" ADD CONSTRAINT "sponsorship_programs_sponsorship_id_sponsorships_id_fk" FOREIGN KEY ("sponsorship_id") REFERENCES "public"."sponsorships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsorship_programs" ADD CONSTRAINT "sponsorship_programs_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_confirmed_by_user_id_users_id_fk" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_slug_unique" ON "categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "categories_sector_idx" ON "categories" USING btree ("sector");--> statement-breakpoint
CREATE INDEX "opportunities_org_idx" ON "opportunities" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "opportunities_type_idx" ON "opportunities" USING btree ("type");--> statement-breakpoint
CREATE UNIQUE INDEX "opportunity_applications_unique" ON "opportunity_applications" USING btree ("opportunity_id","user_id");--> statement-breakpoint
CREATE INDEX "opportunity_applications_user_idx" ON "opportunity_applications" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "opportunity_categories_unique" ON "opportunity_categories" USING btree ("opportunity_id","category_id");--> statement-breakpoint
CREATE INDEX "opportunity_categories_category_idx" ON "opportunity_categories" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "program_categories_unique" ON "program_categories" USING btree ("program_id","category_id");--> statement-breakpoint
CREATE INDEX "program_categories_category_idx" ON "program_categories" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "program_cohorts_program_idx" ON "program_cohorts" USING btree ("program_id");--> statement-breakpoint
CREATE INDEX "program_cohorts_status_idx" ON "program_cohorts" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "program_enrollments_cohort_user_unique" ON "program_enrollments" USING btree ("cohort_id","user_id");--> statement-breakpoint
CREATE INDEX "program_enrollments_user_idx" ON "program_enrollments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "program_enrollments_sponsorship_idx" ON "program_enrollments" USING btree ("sponsorship_id");--> statement-breakpoint
CREATE UNIQUE INDEX "programs_slug_unique" ON "programs" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "sponsorship_programs_unique" ON "sponsorship_programs" USING btree ("sponsorship_id","program_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sponsorships_slug_unique" ON "sponsorships" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "sponsorships_org_idx" ON "sponsorships" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "sponsorships_owner_idx" ON "sponsorships" USING btree ("owner_user_id");
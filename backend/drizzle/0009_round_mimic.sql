ALTER TABLE "user_profiles" ADD COLUMN "first_name" varchar(38);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "other_names" varchar(38);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "surname" varchar(38);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "date_of_birth" varchar(10);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "gender" varchar(16);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "marital_status" varchar(24);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "state_of_origin" varchar(80);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "lga_of_origin" varchar(120);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "state_of_residence" varchar(80);
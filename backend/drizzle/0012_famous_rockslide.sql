CREATE TABLE "platform_admin_used_refresh_tokens" (
	"token_hash" varchar(64) PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "created_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD COLUMN "decided_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "posted_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "organization_verification_submissions" ADD COLUMN "decided_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "created_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD COLUMN "confirmed_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "platform_admin_used_refresh_tokens" ADD CONSTRAINT "platform_admin_used_refresh_tokens_session_id_platform_admin_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."platform_admin_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_admin_used_refresh_session_idx" ON "platform_admin_used_refresh_tokens" USING btree ("session_id");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_created_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("created_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_wallet_items" ADD CONSTRAINT "credential_wallet_items_decided_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("decided_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_posted_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("posted_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_verification_submissions" ADD CONSTRAINT "organization_verification_submissions_decided_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("decided_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_created_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("created_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_confirmed_by_admin_id_platform_admins_id_fk" FOREIGN KEY ("confirmed_by_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE no action ON UPDATE no action;
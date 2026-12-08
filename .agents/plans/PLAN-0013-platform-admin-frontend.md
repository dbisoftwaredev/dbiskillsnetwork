# Plan id
PLAN-0013

# Title
Platform Admin Console (`/platform-admin`) & Isolated Platform Admin Identity

# Status
DRAFT

# Created at
2026-12-08

# Updated at
2026-12-08

# Owner
Jed (Full-Stack — Backend & `/platform-admin` workspace)

# Related plan
`PLAN-0001`, `PLAN-0002`, `PLAN-0011`, `PLAN-0012`

# Affected repos
`backend/`, `platform-admin/` (new standalone TailAdmin Next.js workspace `@dbi/platform-admin`), `package.json` (`workspaces`), `frontend/next.config.mjs` (`/platform-admin` proxy rewrite to `PLATFORM_ADMIN_ORIGIN`, default `http://127.0.0.1:3002`)

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — DBI Soft-Launch Operations Desk (December 2026):**
> A DBI Operations Officer (`DBI_ADMIN` with email OTP MFA enabled) opens `https://dsn.dbi.edu.ng/platform-admin/login` — a dedicated admin sign-in portal completely separate from public talent/employer accounts. After completing the 6-digit email OTP check, she lands on `/platform-admin` and in one desktop-optimized console:
> 1. Reviews pending **Organization Verification** submissions (verifying CAC numbers and approving or rejecting with a mandatory reason).
> 2. Reviews **RPL Certification** submissions (opening signed certificate evidence previews and approving a CCNA credential so the candidate's Digital Skills Passport updates to `Verified via RPL (CCNA)`).
> 3. Adds a new ICT category (*"Satellite & VSAT Systems"*), schedules a **Benin River** cohort under an existing Digital Stem League program, and posts a platform-verified opportunity.
> 4. Confirms DBI payment receipt on a newly pledged corporate **Sponsorship** (activating it from `PLEDGED` to `ACTIVE`), nominates sponsored trainees into the cohort, toggles sponsor visibility if requested, and reviews the impact report and audit log.

---

# Summary
Build the **Platform Admin Console** at `/platform-admin` (`https://dsn.dbi.edu.ng/platform-admin`, with isolated sign-in at `/platform-admin/login`), owned end-to-end (Backend + Frontend) by Jed. Platform Admins are stored in a dedicated **`platform_admins`** table completely separated from the public `users` table and `/api/v1/auth/*`.

This plan uses **Option 2 — Standalone TailAdmin Workspace (`/platform-admin`)**: download **TailAdmin Free Next.js** (`TailAdmin/free-nextjs-admin-dashboard`, MIT-licensed) into a top-level workspace **`/platform-admin`** (`@dbi/platform-admin`, local port `3002`), re-skinned to the strict 5-color DBI palette (`#10263B` Midnight Navy, `#128F8A` Ocean Teal, `#64DCD1` Electric Mint, `#F2F5FA` Cloud White, `#D9AB60` Warm Gold). Configuring `basePath: '/platform-admin'` in `platform-admin/next.config.mjs` alongside a `/platform-admin` proxy rewrite via `PLATFORM_ADMIN_ORIGIN` on `dsn.dbi.edu.ng` serves the console cleanly at `https://dsn.dbi.edu.ng/platform-admin` and `https://dsn.dbi.edu.ng/platform-admin/login` while keeping Tailwind CSS and TailAdmin dependencies 100% isolated from Kate's pure-CSS `/frontend`. All browser requests use client-side `fetch('/api/v1/...')` with `application/json` (no Next.js Server Actions) and no `.env` inside `/platform-admin` (proxied via Next.js rewrites to `API_ORIGIN`).

---

# For Backend API

## Database Schema Updates (`next generated Drizzle migration`)
- **New Tables (Isolated Admin Identity)**
  - `platform_admins`: `id` (`uuid` PK), `email` (unique `varchar(254)`), `first_name` (`varchar(80)`), `last_name` (`varchar(80)`), `password_hash` (`varchar(255)`, Argon2id), `role` (`DBI_ADMIN` | `SUPER_ADMIN`), `is_active` (`boolean`, default `true`), `mfa_enabled` (`boolean`, default `true`), `last_login_at`, `created_at`, `updated_at`.
  - `platform_admin_refresh_tokens`: `id`, `admin_id` (`uuid` FK → `platform_admins.id` cascade), `token_hash` (unique), `expires_at`, `revoked_at`, `created_at`.
  - `platform_admin_otp_challenges`: `id`, `admin_id` (`uuid` FK → `platform_admins.id` cascade), `challenge_hash` (unique), `code_hash`, `expires_at`, `attempt_count`, `consumed_at`, `created_at`.
- **Additive Governance Attribution Columns (Nullable Foreign Keys → `platform_admins.id`)**
  - `audit_logs.actor_admin_id`
  - `organization_verification_submissions.decided_by_admin_id`
  - `credential_wallet_items.decided_by_admin_id`
  - `categories.created_by_admin_id`
  - `programs.created_by_admin_id`
  - `sponsorships.confirmed_by_admin_id`
- **Token & Guard Isolation**
  - Admin access tokens include `principalType: 'PLATFORM_ADMIN'` and `adminRole`.
  - User `JwtAuthGuard` rejects `PLATFORM_ADMIN` tokens; `PlatformAdminGuard` rejects `TALENT`/`ORGANIZATION_REPRESENTATIVE` tokens and verifies `platform_admins` (`isActive === true` and `mfaEnabled === true`) directly from PostgreSQL on every request.
  - **No public admin registration endpoint**: initial `SUPER_ADMIN` is provisioned via CLI (`npm.cmd run admin:seed -w backend`), and additional admins are created/deactivated exclusively by a `SUPER_ADMIN`.
- **Initial Seeded `SUPER_ADMIN` (`npm.cmd run admin:seed -w backend`)**
  - `email`: `jedhppc@gmail.com`
  - `firstName`: `Jed`
  - `lastName`: `Ogwumike`
  - `role`: `SUPER_ADMIN` (`isActive: true`, `mfaEnabled: true`)
  - **Random Password Generation**: Generates a cryptographically random high-entropy password via `node:crypto` at execution time (unless `ADMIN_SEED_PASSWORD` is explicitly provided), stores only its Argon2id hash in `platform_admins.password_hash`, and prints the generated password once to stdout so the operator can save it (**never** stored in Git, `.env.example`, or plan files).

## Endpoints
- **New Backend Endpoints**
  - [ ] `POST /api/v1/admin/auth/signin` — Verify `platform_admins` email + password and issue an email OTP MFA challenge (no token issued before MFA).
  - [ ] `POST /api/v1/admin/auth/mfa/challenge` — Verify 6-digit OTP code and issue `PLATFORM_ADMIN` access + refresh tokens.
  - [ ] `POST /api/v1/admin/auth/refresh` — Rotate the refresh cookie and return a fresh access token.
  - [ ] `POST /api/v1/admin/auth/signout` — Revoke the session and clear its refresh cookie.
  - [ ] `GET /api/v1/admin/auth/me` — Return authenticated `platform_admins` profile (`id`, `email`, `firstName`, `lastName`, `role`, `mfaEnabled`, `lastLoginAt`).
  - [ ] `GET /api/v1/admin/admins`, `POST /api/v1/admin/admins`, `PATCH /api/v1/admin/admins/:id` — `SUPER_ADMIN`-only management of Platform Admin accounts (`DBI_ADMIN` / `SUPER_ADMIN`, activate/deactivate).
  - [ ] `GET /api/v1/admin/overview` — Aggregated admin dashboard counts (pending org verifications, pending RPL verifications, pledged/active sponsorships, active programs/cohorts, active opportunities).
  - [ ] `GET /api/v1/admin/sponsorships` — List all sponsorships (filterable by `status`, including `PLEDGED` awaiting payment confirmation).
  - [ ] `GET /api/v1/admin/audit-logs` — Paginated read-only audit log viewer (`action`, `targetType`, `actorUserId`, `actorAdminId`, `createdAt`, `metadata`).
- **Existing admin routes** — Keep the existing `/admin/*` URLs for organization and RPL decisions, category writes, program creation, and sponsorship payment confirmation. Replace the stacked public JWT and legacy admin guards with isolated admin authentication. Pass a typed admin principal through services and audit writes.
- **Public and tenant routes** — Keep existing public catalog and location reads and the current employer, sponsor and storage-owner contracts. Remove public-user admin exceptions in opportunities, sponsorship and storage at cutover.
- **Additional console contracts** (relative to `/api/v1`)
  - `GET /admin/categories` includes inactive categories. `GET /admin/programs` returns management records and their cohorts. `POST /admin/programs/:id/cohorts` schedules a cohort for an existing program. Validate categories, dates, capacity and State/LGA server-side against PLAN-0012 rules.
  - `GET /admin/opportunities` and `POST /admin/opportunities` list and create platform-posted opportunities. `GET /admin/opportunities/:id/applicants` returns only consented shortlist fields for platform-posted opportunities. Employer shortlist authorization stays with the employer contract.
  - `GET /admin/sponsorships/:id` supplies the detail record. Add `GET /admin/sponsorships/:id/impact-report`, `GET/POST /admin/sponsorships/:id/candidates`, `PATCH /admin/sponsorships/:id/candidates/:enrollmentId` and `PATCH /admin/sponsorships/:id/visibility`. Reuse state-transition, enrollment, disclosure and sponsor visibility rules. Confirming a recorded payment is an audited, idempotent transition. Conflicting replays return a conflict.
  - `GET /admin/passport/rpl-verifications/:credentialId/evidence` resolves the object from the review record and issues a short-lived signed link after authorization. Return private, non-cacheable responses and redact links from logs.
  - Publish request and response DTOs, filters, bounded pagination, stable ordering, role requirements and errors in Swagger before wiring the UI. Require a reason for rejection and reject stale decisions. Commit governance changes and success audit events together. Restrict broad historical audit access to `SUPER_ADMIN`, redact metadata and audit evidence and shortlist access.

## Implement in Phases
- **Phase 1**: Schema updates (`platform_admins`, `platform_admin_refresh_tokens`, `platform_admin_otp_challenges`, nullable `*_admin_id` columns), the next generated Drizzle migration, and `npm.cmd run admin:seed -w backend` CLI script.
- **Phase 2**: `PlatformAdminAuthModule` (`/api/v1/admin/auth/*`, `/api/v1/admin/admins`), updated `PlatformAdminGuard` enforcing token principal isolation + live DB checks, plus `/api/v1/admin/overview`, `/api/v1/admin/sponsorships`, and `/api/v1/admin/audit-logs`.
- **Phase 3**: Unit tests for token isolation & admin RBAC guards, Swagger contract verification, and live DB migration + smoke checks.

---

# For Frontend (`/platform-admin` — TailAdmin Free Next.js Workspace)

## Features
- **TailAdmin Free Next.js (`TailAdmin/free-nextjs-admin-dashboard`, MIT) Isolated Workspace**: Installed in top-level `/platform-admin` (`@dbi/platform-admin`, port `3002`) so Tailwind CSS and TailAdmin UI components remain completely isolated from Kate's pure-CSS `/frontend`.
- **Route & Proxy Wiring (`basePath: '/platform-admin'`)**: Configured with `basePath: '/platform-admin'` and `/api/:path*` → `${API_ORIGIN}/api/:path*` in `platform-admin/next.config.mjs`, plus a `PLATFORM_ADMIN_ORIGIN` rewrite in `frontend/next.config.mjs` (default `http://127.0.0.1:3002`) so `https://dsn.dbi.edu.ng/platform-admin` and `/platform-admin/login` work seamlessly under the main domain under the PLAN-0010 cPanel deployment.
- **DBI Palette Re-Skin**: TailAdmin Tailwind tokens re-skinned to Midnight Navy (`#10263B` sidebar/headers), Ocean Teal (`#128F8A` primary actions), Electric Mint (`#64DCD1` verified accents), Cloud White (`#F2F5FA` canvas), and Warm Gold (`#D9AB60` pending/warning badges).
- **Strict Client-Side `fetch()` Transport & No Local `.env`**: All reads and mutations call `/api/v1/*` with `application/json` (no `'use server'` Next.js Server Actions) and keep the admin access token in memory and the refresh credential in an admin-scoped HttpOnly cookie.
- **Access Isolation**: Unauthenticated visitors to `/platform-admin/*` redirect to `/platform-admin/login`. Non-admin or expired sessions show explicit auth errors without exposing admin data.

## Sub Features
- Strip unused TailAdmin template demos (e-commerce/calendar/chart showcase pages) and wire real DBI API endpoints.
- Pending count badges on sidebar navigation (*Org Verifications*, *RPL Credentials*, *Sponsorships*).
- Slide-over detail drawers for CAC review, RPL signed evidence preview, and opportunity applicant shortlists.
- Mandatory rejection-reason validation before submit on Organization & RPL decision controls.
- Nigerian State/LGA cascading selects (from `/api/v1/locations/states` and `/api/v1/locations/states/:state/lgas`) + multi-category checkboxes when creating programs, cohorts, and opportunities.

## Pages (under `platform-admin/src/app/`, served at `/platform-admin/*` via `basePath`)
- [ ] `platform-admin/src/app/login/page.tsx` → `/platform-admin/login` — Dedicated Platform Admin Sign-In (`email` + `password`) and 6-digit email OTP MFA verification step.
- [ ] `platform-admin/src/app/(admin)/layout.tsx` & `page.tsx` → `/platform-admin` — TailAdmin Sidebar/Header Admin Shell & Overview KPI dashboard with quick links to pending queues.
- [ ] `platform-admin/src/app/(admin)/verifications/page.tsx` → `/platform-admin/verifications` — Organization CAC verification queue (Approve / Reject with mandatory reason).
- [ ] `platform-admin/src/app/(admin)/rpl/page.tsx` → `/platform-admin/rpl` — RPL certification review queue with signed evidence file preview (`GET /api/v1/storage/signed-download`) and Approve / Reject workflow.
- [ ] `platform-admin/src/app/(admin)/categories/page.tsx` → `/platform-admin/categories` — Categories manager across `TELECOMMS`, `TECH`, and `ICT` (filter, create, edit, toggle active).
- [ ] `platform-admin/src/app/(admin)/programs/page.tsx` → `/platform-admin/programs` — Programs, courses & cohorts manager (multi-category chips, scheduled cohorts, State/LGA venue setup).
- [ ] `platform-admin/src/app/(admin)/sponsorships/page.tsx` & `[id]/page.tsx` → `/platform-admin/sponsorships` & `/platform-admin/sponsorships/[id]` — Sponsorships queue (Pledged, Active, Showcase), DBI payment confirmation (`paymentReference` + notes), impact report metrics, sponsor visibility toggle, and sponsored candidate nomination/status updates.
- [ ] `platform-admin/src/app/(admin)/opportunities/page.tsx` → `/platform-admin/opportunities` — Platform opportunities list, multi-category creation form, and consenting applicants viewer with verified Passport skills.
- [ ] `platform-admin/src/app/(admin)/admins/page.tsx` → `/platform-admin/admins` — Platform Admin accounts management (`SUPER_ADMIN` only).
- [ ] `platform-admin/src/app/(admin)/audit/page.tsx` → `/platform-admin/audit` — Read-only filterable audit trail viewer.

## Implement in Phases
- **Phase 1 (Template Bootstrap, Proxy Wiring, Login & Core Queues)**: Download `TailAdmin/free-nextjs-admin-dashboard` (MIT) into `/platform-admin`, add `"platform-admin"` to root `package.json` `workspaces`, strip demo pages, configure `basePath: '/platform-admin'` + `/api/:path*` rewrite in `platform-admin/next.config.mjs` (plus `PLATFORM_ADMIN_ORIGIN` rewrite in `frontend/next.config.mjs`), re-skin Tailwind tokens to the 5-color DBI palette, and implement `/platform-admin/login`, Overview (`/platform-admin`), Organization Verifications (`/platform-admin/verifications`), and RPL Verifications (`/platform-admin/rpl`).
- **Phase 2 (Digital Stem League Operations)**: Categories (`/platform-admin/categories`), Programs & Cohorts (`/platform-admin/programs`), Sponsorships & Detail (`/platform-admin/sponsorships`, `/platform-admin/sponsorships/[id]`), and Opportunities (`/platform-admin/opportunities`).
- **Phase 3 (Admin Governance, Accessibility & Automated Tests)**: Admin Accounts (`/platform-admin/admins`), Audit Log (`/platform-admin/audit`), WCAG AA keyboard/focus-trap checks, and Playwright E2E tests covering admin login + MFA OTP, token isolation, org/RPL decisions, category creation, and sponsorship payment confirmation.

## Identity, attribution and cutover

- Use separate admin JWT signing configuration, issuer, audience, principal type and session ID. Validate completed MFA and check the live account, role and session on each protected request. Public and optional JWT guards must never accept admin credentials, and legacy public admin roles lose console access at cutover.
- Normalize email and enforce case-insensitive uniqueness. Use existing backend mail infrastructure. Make OTPs short-lived, single-use, challenge-bound and protected by a keyed digest. Bound attempts, send frequency and resends by account and source. Invalidate superseded challenges and consume them atomically.
- Add single-use, expiring setup and recovery credentials. Publish `POST /api/v1/admin/auth/setup` and `POST /api/v1/admin/auth/password-reset/{request,confirm}` and implement their console forms. Both flows return to normal password plus OTP sign-in. Use generic auth failures, redact security events and prevent concurrent operations from removing the last active super admin.
- Return the access token in JSON and issue the refresh credential as a host-only, Secure-in-production, HttpOnly, SameSite=Strict cookie limited to `/api/v1/admin/auth`. Verify the request origin on cookie-authenticated mutations. Bootstrap the session via refresh on reload and mark authenticated responses private and non-cacheable. Add session and token family IDs to support atomic rotation, replay detection and revocation. Test concurrent tabs. Revoke sessions on sign-out, reset, deactivation and role changes.
- Keep the requested seed identity in operator configuration and use synthetic test accounts. Make bootstrap idempotent and preserve credentials and account state on reruns. Print generated secrets only from a private operator terminal.
- Add `opportunities.posted_by_admin_id` alongside the listed attribution columns. Preserve historical user actor fields and system events. Use admin IDs only in admin foreign keys and deactivate accounts to retain history. Generate the next migration from the current journal after syncing with `dev`. This checkout ends at `0009_round_mimic`.
- Inventory legacy operators and callers, provision isolated accounts and verify OTP delivery in staging. Apply additive schema first, then coordinate console deployment and authorization cutover. Redirect the old `/admin/verifications` page after validation. Test recovery from a failed console deployment with admin endpoints closed where needed. Any rollback requiring restoration of legacy user privileges needs a separate authorized decision.

## Deployment and acceptance

- Pin the reviewed TailAdmin revision, retain its license notice and use the root npm lockfile. Update root local startup, build, typecheck, test and Playwright setup for the console workspace. Verify the existing public workflows.
- Confirm cPanel host support for a third process and document staging promotion, restart and rollback. Proxy the exact `/platform-admin` path and its descendants, including prefixed assets. On the canonical host, the existing frontend rewrite routes `/api/v1/*` to NestJS. For direct-port access in development, test the console rewrite for unprefixed API URLs with `basePath: false`. Check deep links, redirects, cookies, true REST status codes, cache headers and a failed admin upstream.
- Sequence delivery through additive migration and isolated auth, then core queues and cutover, then operational views and governance. Complete the fresh and upgrade database checks before rollout. Stage the console before enabling production access.
- Backend acceptance covers token isolation in both directions, legacy role rejection, tenant and ownership boundaries, expired OTP and replay, rate limits, refresh races, revocation, recovery, last-super-admin protection, correct actor IDs, concurrent decisions, idempotent payment confirmation, evidence authorization, applicant disclosure and sanitized audit metadata.
- Browser acceptance covers login, MFA, reload, deep links, logout, both admin roles, all queue and governance workflows, keyboard operation, drawer focus restoration, accessible status messages, contrast and responsive overflow. Verify public sign-in, sponsor and employer flows end to end.
- Obtain operations approval for deployment and access scope and privacy review for evidence, applicant disclosures and audit retention. Record the linked PR or commit, migration ID, test outcomes, reviewer and staging demo in the activity log before checking implementation tasks.

# Implementation progress — 2026-12-08

Compared the plan with controllers, guards, schema, workspace configuration and deployment at `d6f9eb546b7ba9aefc8088dcce81524926a50ef9` on `feat/plan-0013-platform-admin-phase1`. The checkout uses legacy user-backed admin authorization and has no standalone console workspace. This revision records proposed contracts. Implementation, migrations, runtime verification and approval remain pending.


## Account provisioning and password reset acceptance

- The configured bootstrap account is **jedhppc@gmail.com** (Jed Ogwumike). Its random initial password is generated only when the implemented seed command creates the account. It is displayed once in the operator's private terminal and stored only as a hash. A rerun leaves the password intact. If the initial password is lost, the operator uses email recovery.
- Add **Forgot password** on `/platform-admin/login` and a reset form at `/platform-admin/reset-password`. The existing planned admin recovery endpoints send an expiring, single-use link to the registered admin email. Successful reset revokes admin sessions and requires a fresh password and email OTP at sign-in.
- In `/platform-admin/admins`, a `SUPER_ADMIN` can invite additional admins and choose their role. The invitation goes to the new admin's email and links to `/platform-admin/setup`, where the recipient chooses their own password. Pending invitations grant no access. Add `POST /api/v1/admin/admins/:id/password-reset` so a super admin can send another admin a recovery link.
- Add a `SUPER_ADMIN`-only **User password resets** page at `/platform-admin/users` for exact-email lookup of public accounts. Expose `GET /api/v1/admin/users?email=...` with a minimal response and `POST /api/v1/admin/users/:id/password-reset` to send the existing public reset flow to the address on file. Keep this flow separate from admin identity and recovery. Operators neither see nor set the replacement password. Revoke the affected account's sessions after successful redemption. Keep eligibility and sign-in rules for disabled accounts unchanged.
- Rate-limit and audit reset and invitation requests and outcomes with the operator and target IDs where available. Exclude passwords, reset credentials and links from responses and audit logs. Test both account stores, cross-store rejection, role denial, expired and replayed links, session revocation, and both email and console flows.

## Follow-up review — 2026-12-08

Clarified the seed credential lifecycle, confirmed self-service admin recovery, and added super-admin invitations and reset initiation for admin and public accounts. Proposed API and UI contracts remain in draft.

## Account-management implementation — 2026-12-08

Added standalone console pages for admin sign-in, email OTP, setup, self-service recovery, admin invitations, and reset-link initiation for admin and public accounts. Implemented separate admin JWT/session validation, reviewed Swagger routes and generated additive migrations `0010_abnormal_morph` and `0011_amusing_husk`. Bootstrap is wired to `npm.cmd run admin:seed -w backend` for use in a private terminal after migration. The initial account was not seeded in this run. The existing public reset implementation revokes refresh tokens on redemption. Previously issued public access tokens can expire under the existing policy.

This slice uses scoped DBI CSS in the standalone workspace. TailAdmin integration, legacy operational authorization cutover, operational queues, full refresh-family replay handling, deployment and real database/email acceptance remain pending. No checklist item is certified without linked implementation and acceptance evidence.

## Environment passwords — 2026-12-08

Dev and production manage their admin passwords independently. No shared password or bootstrap run is requested. The existing seed CLI is an optional provisioning tool if an environment ever needs its first admin account.


## Admin account governance — 2026-12-08

Implemented role changes, deactivation and reactivation in the console and PATCH /api/v1/admin/admins/:id. Governance transactions protect the last active MFA-enabled super admin and revoke sessions and outstanding challenges on changes. The audit event records the previous and new account state. Pending invitees complete setup before account changes.

Backend and standalone console builds passed. Backend tests passed 29/29 and mocked-API Playwright checks passed 8/8 on desktop and mobile. No staging database migration, account provisioning, or email delivery verification was performed. Real-environment acceptance and the authorization cutover for operational queues remain open.

## Operational console and local verification — 2026-12-08

Added console views and isolated admin APIs for organization and RPL queues, record-bound signed RPL evidence, categories, program and cohort management, platform postings and consented shortlists, sponsorship operations, overview counts, and the restricted audit feed. Admin actions use isolated admin IDs. Legacy public admin exceptions were removed from these operational routes. Added migration 0012_famous_rockslide for attribution and refresh replay history.

Local verification passed typecheck, workspace production builds, 29 backend tests and 22 frontend tests. Playwright passed 16 cases in the full run, and the two organization review cases passed after narrowing their alert selector and rerunning. Fresh and upgrade migrations passed in isolated PGlite, along with synthetic MFA, refresh reuse revocation, stale decision rejection and audit attribution.

The console uses the standalone scoped DBI CSS interface. TailAdmin integration, complete paging and live acceptance of all operational flows, staging database/email/storage checks, and cPanel deployment approval remain open. No dev or production credentials or databases were changed. Checklist evidence still requires the linked implementation and release review.

## Operational list pagination — 2026-12-08

Added validated offset and limit parameters to organization and RPL verification queues, platform opportunities, sponsorships and the admin account directory. The console uses 25 rows per page and requests one additional row to determine whether there is another page. Changing the sponsorship status filter returns to page one. Audit already had separate paging.

Backend and console builds passed, backend tests passed 30/30, and the new mocked-API desktop and mobile queue pagination checks passed. No migration or environment change was required. Full live acceptance, TailAdmin integration and cPanel release remain open.

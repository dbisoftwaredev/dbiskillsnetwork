# Plan id
PLAN-0018

# Title
Platform Admin User Management and Account Statistics

# Status
IN_PROGRESS

# Created at
2026-12-09

# Updated at
2026-12-09

# Owner
Jed (Backend API and Platform Admin)

# Related plan
PLAN-0001 (portal identities), PLAN-0013 (Platform Admin), PLAN-0015 (user lookup)

# Affected repos
dbiskillsnetwork — backend and frontend/app/platform-admin

# Approval
status: APPROVED approved_by: "Jed" approved_at: "2026-12-09"

---

# Scenario / Example

A trainee contacts DBI because they cannot sign in. A Super Admin searches for their email, sees whether they verified it and whether the account is suspended, then uses the existing password-reset action if appropriate. On the Overview, the Super Admin can see how many accounts were created this month and how many still need email verification.

# Summary

The deployed Overview shows operational totals for verifications, sponsorships, programs, cohorts and opportunities. The code already has a user lookup and assisted password resets. Add a browsable directory for portal users, an account detail view, reversible suspension, and account statistics. Keep the separate Admin accounts workspace for staff identities. The first release covers account support and registration metrics. Defer exports, bulk actions, deletion, impersonation and manual changes to email verification, identity or organization roles.

# For Backend API

- Reuse the isolated Platform Admin authentication and audit mechanisms. Propose Super Admin access for the directory, account details, statistics and suspension in the first release. Preserve the existing password-reset and lookup permissions and behavior.
- Use the canonical portal users table for counts. Include portal accounts once per user ID, with totals by account type and separate totals for email verified, awaiting email verification and suspended. Verification and suspension can overlap. Show new registrations for a selected period with a daily trend, based on account creation time. Default to the last 30 calendar days in Africa/Lagos and use inclusive start and exclusive end bounds. Lifetime totals reflect current state. Signup totals reflect the selected period. Leave engagement metrics for a future plan with reliable sign-in events.
- Return a bounded, paginated directory with stable ordering, name or email search, and filters for account type, email verification and suspension. Limit detail to account ID, name, email, account type, creation date and verification and suspension states. Use private, no-store responses.
- Add reversible suspension with a reason and an audit record identifying the actor and target. Revoke refresh tokens in the same transaction. Enforce suspension for existing access tokens and across password, MFA, OAuth and refresh paths. Restoration requires a fresh sign-in. Handle retries and concurrent actions without duplicate transition events. Preserve related records and existing email-verification state.
- Publish proposed endpoints in Swagger at `/api/docs-json` and confirm the contract before UI integration.
  - `GET /api/v1/admin/users/directory` — paginated directory. Keep `GET /api/v1/admin/users` for existing lookup callers.
  - `GET /api/v1/admin/users/:id` — support detail.
  - `GET /api/v1/admin/user-stats` — lifetime counts and selected-period registration series.
  - `PATCH /api/v1/admin/users/:id/status` — suspend or restore.
  - Reuse `POST /api/v1/admin/users/:id/password-reset` for assisted reset.

# For Frontend

- Add a **Users** entry under Governance. Expand `/platform-admin/users` with directory, filters, pagination and contextual password reset. Add `/platform-admin/users/[id]` for account detail and confirmed suspend or restore actions.
- Add a **User statistics** section to the Platform Admin Overview with total accounts, verified and awaiting verification counts, suspended accounts, new registrations and a trend with accessible daily values. Use the existing portal shell, components and JSON fetch client. Show loading, empty and failure states independently of the existing overview cards.

# Delivery and acceptance

- [x] Deliver the read-only APIs and Users workspace. Verify filters, pagination, role checks, minimal detail fields and continued support for existing lookup and reset callers.
- [x] Deliver statistics and Overview integration. Compare results against seeded account data, including users with multiple memberships, suspended verified users, empty periods and Africa/Lagos day boundaries.
- [x] Deliver suspension and restore with a forward migration if needed. Verify access-token rejection, refresh revocation, alternate sign-in paths, concurrent requests, audited transitions and record preservation.
- [x] Run backend and frontend automated tests, typecheck, build and Platform Admin Playwright coverage. Verify ordinary portal users and unauthorized staff receive no admin data.
- [ ] Complete deployed acceptance, including manual keyboard and screen-reader checks, and record release evidence.

# Implementation progress — 2026-12-09

Drafted from the portal screenshot and repository review. No implementation tasks are marked complete.


# Implementation progress — 2026-12-09

- Implemented the Users workspace, account statistics and suspension/restore in commit `0490b3f68c4e93ef723d2cecc786fa7b9f4cb54a` on `codex/plan-0018-admin-users`.
- `npm.cmd test` passed 42 backend and 32 frontend tests. `npm.cmd run typecheck` and `npm.cmd run build` passed. `npm.cmd run test:browser -- --workers=2` passed all 28 desktop and mobile checks.
- Disposable PostgreSQL passed fresh and upgrade migration `0014_portal_user_suspension`, Swagger response schemas, role restrictions, account counts and Lagos date boundaries, concurrent suspension, refresh and access-token revocation, MFA challenge invalidation, and Google sign-in rejection for suspended accounts.
- Pending release review and signed-in acceptance on the deployed portal. The migration has been exercised in disposable PostgreSQL. Apply it to the target database before deploying the updated API.

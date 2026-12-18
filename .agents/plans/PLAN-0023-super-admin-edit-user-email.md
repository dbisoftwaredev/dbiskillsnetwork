# Plan id
PLAN-0023

# Title
Super Admin Direct User Account Email Edit / Rename

# Status
COMPLETED

# Created at
2026-12-18

# Updated at
2026-12-18

# Owner
Jed (Backend & `/platform-admin`)

# Related plan
`PLAN-0018`, `PLAN-0022`

# Affected repos
`backend/` (`src/platform-admin/`), `frontend/app/platform-admin/` (`portal-users.tsx`), `tests/`

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — Correcting a User's Email Without Verification Delay:**
> A trainee or organization representative registered with a typo in their email address (e.g., `amaka.okafor@gmial.com`) or switched to a new corporate email and cannot access their old inbox to verify a change. A `SUPER_ADMIN` opens `/platform-admin/users/[id]`, clicks **Edit email**, types the corrected email (`amaka.okafor@gmail.com`), and saves. The user's account email updates immediately with no email verification step required, active sessions and stale tokens bound to the old email are revoked, and the change is recorded in `audit_logs`.

---

# Summary
Allow an authenticated `SUPER_ADMIN` in `/platform-admin` to edit or rename a public user's account email (`users.email`) directly without requiring email verification:
- **Backend**: Add `PATCH /api/v1/admin/users/:id/email` (`SUPER_ADMIN`-only via `IsolatedAdminGuard` + `SuperAdminGuard`) in `backend/src/platform-admin/platform-admin.module.ts` backed by `PlatformUsersService.updateEmail` (`backend/src/platform-admin/platform-users.service.ts`). Normalizes the email, enforces case-insensitive uniqueness (`409 Conflict`), sets `emailVerifiedAt` if previously unverified (no verification email sent), revokes active sessions/tokens/challenges, and writes an `audit_logs` record. No database schema migration is required.
- **Frontend**: Add an inline **Edit email** form in `UserDetail` (`frontend/app/platform-admin/portal-users.tsx`) on `/platform-admin/users/[id]` using client-side `fetch()` (`application/json`).

---

# For Backend API
- **Features**
  - **DTO Validation (`UpdatePortalUserEmailDto`)**: Validate `email` with `@IsEmail()`, `@MaxLength(254)`, and `@ApiProperty({ example: 'user@example.com' })`; normalize with `.trim().toLowerCase()`.
  - **Strict `SUPER_ADMIN` Authorization**: Gate `PATCH /api/v1/admin/users/:id/email` with `IsolatedAdminGuard` + `SuperAdminGuard` (unauthenticated -> `401`, public user JWT -> `401`, `DBI_ADMIN` / `SPONSOR_REPORTER` -> `403`).
  - **Direct Email Update (`PlatformUsersService.updateEmail`)**:
    - Lock target row in `users` (`for('update')`); throw `404 NotFoundException('Portal user not found')` if missing.
    - If `user.email.toLowerCase() === nextEmail`, return `{ id, email: user.email, emailVerifiedAt: user.emailVerifiedAt }` without revoking sessions or writing a redundant audit row.
    - Check for existing account with `lower(users.email) = nextEmail` (and handle PostgreSQL unique violation `23505`) -> `409 ConflictException('An account with this email already exists')`.
    - **No email verification needed**: Update `users.email = nextEmail`, `emailVerifiedAt = user.emailVerifiedAt ?? now`, `updatedAt = now`, and increment `users.sessionVersion`.
    - Revoke active `refresh_tokens`, mark unconsumed `password_reset_tokens` as consumed, and delete pending `email_verification_tokens`, `email_otp_challenges`, and `account_setup_tokens` for that user so stale links/codes sent to the old email cannot be redeemed.
    - Record an `audit_logs` entry (`actorAdminId`, `action: 'USER_EMAIL_UPDATED_BY_SUPER_ADMIN'`, `targetType: 'USER'`, `targetId: id`, `metadata: { previousEmail: user.email, newEmail: nextEmail }`).
  - **Security**: Apply `@Throttle(limited)` and `Cache-Control: private, no-store`.
- **Endpoints**
  - [x] `PATCH /api/v1/admin/users/:id/email` — (`200 OK`) `SUPER_ADMIN` updates `users.email` directly with no email verification required, returning `{ id, email, emailVerifiedAt }`.
- **Implement in Phases**
  - **Phase 1**: Add `UpdatePortalUserEmailDto` and `PortalUserEmailResponse` in `backend/src/platform-admin/portal-user.dto.ts`.
  - **Phase 2**: Implement `PlatformUsersService.updateEmail` and wire `PATCH /api/v1/admin/users/:id/email` in `PortalUsersController` (`backend/src/platform-admin/platform-admin.module.ts`) with `SuperAdminGuard`.
  - **Phase 3**: Add unit tests in `backend/test/` covering `SUPER_ADMIN` email rename, `emailVerifiedAt` preservation/backfill without sending verification email, `409 Conflict` on duplicate email (case-insensitive), `404` on unknown user, `403` for non-super-admin roles, idempotent same-email no-op, session/token revocation, and `audit_logs` recording.

---

# For Frontend (`/platform-admin`)
- **Features**
  - **Edit Email Control (`/platform-admin/users/[id]`)**: In `UserDetail` (`frontend/app/platform-admin/portal-users.tsx`), add an **Edit email** button next to **Send reset link**, **Set password**, and **Suspend/Restore account**.
- **Sub Features**
  - Inline `<form method="post" onSubmit={...}>` pre-filled with `user.email` (`type="email"`, `maxLength={254}`, `required`), **Save email** submit button, and **Cancel** button.
  - Submits `PATCH /api/v1/admin/users/:id/email` with `{ email }` via client-side `fetch()` (`application/json`, no Next.js Server Actions).
  - Refreshes `UserDetail` on success (`detail.retry()`), closes the form, and announces `"Email updated to <email>. Existing sessions have been revoked."` via `role="status"`.
  - Surfaces duplicate-email (`409`) or validation (`400`) errors via `role="alert"`.
- **Pages**
  - [x] `frontend/app/platform-admin/users/[id]/page.tsx` (`UserDetail` in `frontend/app/platform-admin/portal-users.tsx`) — Edit/rename user account email directly without email verification.
- **Implement in Phases**
  - **Phase 1**: Add **Edit email** toggle and inline form to `UserDetail` in `frontend/app/platform-admin/portal-users.tsx`.
  - **Phase 2**: Wire `PATCH /api/v1/admin/users/:id/email` and refresh user detail + status/error feedback.
  - **Phase 3**: Add Playwright E2E coverage in `tests/browser/platform-admin.spec.ts` for editing a user's email and handling duplicate-email errors; run `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`, and Playwright.

---

# Implementation progress — 2026-12-18
- Added `UpdatePortalUserEmailDto` and `PortalUserEmailResponse` in `backend/src/platform-admin/portal-user.dto.ts`.
- Implemented `PlatformUsersService.updateEmail` in `backend/src/platform-admin/platform-users.service.ts` and wired `PATCH /api/v1/admin/users/:id/email` in `PortalUsersController` (`backend/src/platform-admin/platform-admin.module.ts`, `SUPER_ADMIN`-only).
- Added the inline **Edit email** form in `UserDetail` (`frontend/app/platform-admin/portal-users.tsx`).
- Added unit tests in `backend/test/portal-users.test.ts` and Playwright E2E tests in `tests/browser/platform-admin.spec.ts`.
- Verified in `.worktrees/plan-0022-direct-password-reset` (`feat/plan-0023-edit-user-email`): `npm.cmd run typecheck`, `npm.cmd test` (`58/58` backend + `40/40` frontend passing), `npm.cmd run build` (`43/43` routes), and `npx.cmd playwright test tests/browser/platform-admin.spec.ts` (`28/28` passing across desktop and mobile).

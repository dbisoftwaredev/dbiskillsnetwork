# Plan id
PLAN-0022

# Title
Super Admin Direct Password Reset for Users & Platform Admins

# Status
COMPLETED

# Created at
2026-12-18

# Updated at
2026-12-18

# Owner
Jed (Backend & `/platform-admin`)

# Related plan
`PLAN-0013`, `PLAN-0016`

# Affected repos
`backend/` (`src/platform-admin/`), `frontend/app/platform-admin/` (`admin-page.tsx`, `portal-users.tsx`), `tests/`

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — Urgent Support Recovery Without Waiting for Reset Email:**
> A trainee or partner organization representative is locked out of their account and cannot receive password-reset emails due to a corporate mail filter. Separately, a `DBI_ADMIN` operator needs their password replaced immediately after losing access. A `SUPER_ADMIN` signs into `/platform-admin`, navigates to `/platform-admin/users` (to look up the public user by email) or `/platform-admin/admins` (to locate the other admin account), types and confirms a new password directly in the console, and saves. The target account can immediately sign in with the new password, all existing refresh tokens/sessions for that account are revoked, and the action is recorded in `audit_logs` without storing or logging any plaintext password.

---

# Summary
Allow an authenticated `SUPER_ADMIN` in the `/platform-admin` console to directly set a new password for any public user (`users`) or any other Platform Admin (`platform_admins`) by typing a new password, complementing the existing email-link reset endpoints (`POST /api/v1/admin/users/:id/password-reset` and `POST /api/v1/admin/admins/:id/password-reset`):
- **Backend**: Add `SUPER_ADMIN`-only endpoints (`POST /api/v1/admin/users/:id/password` and `POST /api/v1/admin/admins/:id/password`) in `AdminAccountsController` (`backend/src/platform-admin/platform-admin.module.ts`) backed by transactional Argon2id hashing, active session/refresh-token revocation, pending reset/challenge cleanup, self-target protection on admin accounts, and `audit_logs` attribution. No database schema migration is required.
- **Frontend (`/platform-admin`)**: Add inline "Set new password" forms (password + confirm password, client-side `fetch()` with `application/json`) on `/platform-admin/users` (`UserResets`) and `/platform-admin/admins` (`AdminAccounts`, for `account.id !== operatorId` and non-pending accounts).

---

# For Backend API
- **Features**
  - **DTO Validation (`SetAdminManagedPasswordDto`)**: Enforce `password` as a string between 12 and 128 characters (`@MinLength(12)`, `@MaxLength(128)`, `@ApiProperty({ minLength: 12, maxLength: 128, format: 'password', writeOnly: true })`), matching `SignUpDto` and `ResetPasswordDto` in `backend/src/auth/auth.dto.ts`.
  - **Strict `SUPER_ADMIN` Authorization**: Both endpoints live on `AdminAccountsController` protected by `@UseGuards(IsolatedAdminGuard, SuperAdminGuard)` so unauthenticated callers receive `401`, public user JWTs are rejected, and `DBI_ADMIN` callers receive `403 Forbidden`.
  - **Direct Public User Password Update (`setUserPassword`)**:
    - Verify target user exists in `users` (`404 NotFoundException` if missing).
    - Hash the new password with `argon2.hash(password, { type: argon2.argon2id })`.
    - Inside a single database transaction:
      - Update `users.passwordHash` and `users.updatedAt`.
      - Revoke all active `refresh_tokens` for that `userId` (`revokedAt = now` where `isNull(refreshTokens.revokedAt)`).
      - Mark any unconsumed `password_reset_tokens` for that `userId` as consumed (`consumedAt = now`).
      - Insert an `audit_logs` row (`actorAdminId`, `action: 'USER_PASSWORD_SET_BY_SUPER_ADMIN'`, `targetType: 'USER'`, `targetId: id`) with no password or hash in `metadata`.
  - **Direct Other-Admin Password Update (`setOtherAdminPassword`)**:
    - Reject self-targeting (`id === actor.id`) with `400 BadRequestException` / `403 Forbidden` (*"Use password reset to change your own password"*).
    - Lock and verify target admin exists in `platform_admins` (`404 NotFoundException` if missing).
    - Reject accounts with an unaccepted `SETUP` challenge in `platform_admin_challenges` with `409 Conflict` (consistent with `updateAccount`).
    - Hash the new password with `argon2id`.
    - Inside a single database transaction:
      - Update `platform_admins.passwordHash` and `platform_admins.updatedAt`.
      - Revoke all active `platform_admin_sessions` for that `adminId` (`revokedAt = now` where `isNull(sessions.revokedAt)`).
      - Delete any pending `platform_admin_challenges` for that `adminId` (`MFA`, `RESET`).
      - Insert an `audit_logs` row (`actorAdminId`, `action: 'PLATFORM_ADMIN_PASSWORD_SET_BY_SUPER_ADMIN'`, `targetType: 'PLATFORM_ADMIN'`, `targetId: id`) with no password or hash in `metadata`.
  - **Security & Non-Regression**: Rate-limit both endpoints with `@Throttle(limited)`, set `Cache-Control: private, no-store`, never return or log passwords/hashes, and keep existing email-based `password-reset` endpoints unchanged.
- **Endpoints**
  - [x] `POST /api/v1/admin/users/:id/password` — (`204 No Content`) `SUPER_ADMIN` sets a new password for a public user (`users.id`), revoking active refresh tokens and recording an audit event.
  - [x] `POST /api/v1/admin/admins/:id/password` — (`204 No Content`) `SUPER_ADMIN` sets a new password for another Platform Admin (`platform_admins.id !== req.admin.id`), revoking active admin sessions and challenges and recording an audit event.
- **Implement in Phases**
  - **Phase 1**: Add `SetAdminManagedPasswordDto` and Swagger decorators in `backend/src/platform-admin/platform-admin.module.ts`.
  - **Phase 2**: Implement `setUserPassword` and `setOtherAdminPassword` in `PlatformAdminService` and wire routes in `AdminAccountsController`.
  - **Phase 3**: Add integration/unit tests covering `SUPER_ADMIN` success, `DBI_ADMIN` `403`, unauthenticated/public-token rejection, self-target rejection, pending-invitation `409`, `404` on unknown ID, password length validation (`< 12` chars -> `400`), refresh-token/session revocation, immediate sign-in with the new password, and `audit_logs` verification.

---

# For Frontend (`/platform-admin`)
- **Features**
  - **Direct User Password Reset (`/platform-admin/users`)**: Extend `UserResets` in `platform-admin/app/admin-page.tsx` so that after finding a user by email, the `SUPER_ADMIN` sees a **"Set new password"** form alongside the existing **"Send reset link"** button.
  - **Direct Other-Admin Password Reset (`/platform-admin/admins`)**: Extend `AdminAccounts` in `platform-admin/app/admin-page.tsx` so each non-pending admin row where `account.id !== operatorId` includes a **"Set password"** toggle/inline form alongside "Change role", "Deactivate/Reactivate", and "Send reset link".
- **Sub Features**
  - Password + Confirm Password fields (`type="password"`, `minLength={12}`, `maxLength={128}`, `required`, `autoComplete="new-password"`), optional show/hide password toggle, and client-side validation ensuring both fields match and meet the 12-character minimum before calling the API.
  - Standard client-side `fetch()` (`application/json`) to `/api/v1/admin/users/:id/password` and `/api/v1/admin/admins/:id/password` (no Next.js Server Actions).
  - Clear form inputs on success and display accessible status feedback (`role="status"`) confirming the password update and session revocation.
- **Pages**
  - [x] `frontend/app/platform-admin/users/[id]/page.tsx` (`UserDetail` in `frontend/app/platform-admin/portal-users.tsx`) — Set a new password directly or send reset link.
  - [x] `frontend/app/platform-admin/admins/page.tsx` (`AdminAccounts` in `frontend/app/platform-admin/admin-page.tsx`) — Set a new password directly for another Platform Admin (`account.id !== operatorId`).
- **Implement in Phases**
  - **Phase 1**: Add reusable `DirectPasswordForm` component in `frontend/app/platform-admin/portal-users.tsx` conforming to the existing DBI 5-color palette and accessibility patterns.
  - **Phase 2**: Wire `UserDetail` and `AdminAccounts` to `POST /api/v1/admin/users/:id/password` and `POST /api/v1/admin/admins/:id/password` via `call(...)`.
  - **Phase 3**: Add Playwright E2E coverage in `tests/browser/` verifying `SUPER_ADMIN` setting a user's password and another admin's password, mismatch/short-password validation, and sign-in with the newly set password; run `npm.cmd run typecheck`, `npm.cmd test`, and `npm.cmd run build`.

---

# Implementation progress — 2026-12-18
- Implemented `SetAdminManagedPasswordDto`, `POST /api/v1/admin/users/:id/password`, and `POST /api/v1/admin/admins/:id/password` in `backend/src/platform-admin/platform-admin.module.ts` and `backend/src/platform-admin/platform-admin.service.ts`.
- Added `DirectPasswordForm` to `UserDetail` (`/platform-admin/users/[id]`) in `frontend/app/platform-admin/portal-users.tsx` and `AdminAccounts` (`/platform-admin/admins`, for `account.id !== operatorId`) in `frontend/app/platform-admin/admin-page.tsx`.
- Added unit tests in `backend/test/platform-admin-governance.test.ts` and Playwright E2E tests in `tests/browser/platform-admin.spec.ts`.
- Verified in `.worktrees/plan-0022-direct-password-reset` (`feat/plan-0022-direct-password-reset`): `npm.cmd run typecheck`, `npm.cmd test` (`56/56` backend + `40/40` frontend passing), `npm.cmd run build` (`43/43` Next.js routes), and `npx.cmd playwright test tests/browser/platform-admin.spec.ts` (`26/26` passing across desktop and mobile).

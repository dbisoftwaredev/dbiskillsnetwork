# Plan id
PLAN-0020

# Title
Reversible Platform Admin Email OTP Toggle (`PLATFORM_ADMIN_EMAIL_OTP_REQUIRED`)

# Status
COMPLETED

# Created at
2026-12-17

# Updated at
2026-12-17

# Owner
Jed (Backend & `/platform-admin` Auth)

# Related plan
`PLAN-0013`

# Affected repos
`backend/` (`config.ts`, `platform-admin/`, `.env.example`), `frontend/app/platform-admin/`, `tests/browser/`

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — Fast Direct Admin Sign-In with One-Flag Reversibility:**
> A DBI Platform Admin enters their email and password on `/platform-admin/login`. Currently, every sign-in pauses to email a 6-digit OTP code (`Enter your verification code`). When the operator wants faster sign-ins without email latency—while keeping the option to turn email OTP back on later—`PLATFORM_ADMIN_EMAIL_OTP_REQUIRED` defaults to `false`, allowing valid password sign-in to issue the admin session directly. Setting `PLATFORM_ADMIN_EMAIL_OTP_REQUIRED=true` in the backend environment immediately restores the 6-digit email OTP prompt without any code changes.

---

# Summary
Introduce a reversible backend configuration flag `PLATFORM_ADMIN_EMAIL_OTP_REQUIRED` (defaulting to `false`, re-enabled anytime with `=true`):
- When `false` (default): `POST /api/v1/admin/auth/signin` verifies the admin's Argon2id password, sets the `dbi_admin_refresh` cookie, and returns `{ emailOtpRequired: false, accessToken }` directly—skipping the OTP email and challenge step.
- When `true`: `POST /api/v1/admin/auth/signin` sends the 6-digit email OTP code and returns `{ emailOtpRequired: true, challengeToken }` so `/platform-admin/login` prompts for the verification code as before.

---

# For Backend API
- **Features**
  - Read `PLATFORM_ADMIN_EMAIL_OTP_REQUIRED` in `backend/src/config.ts` (`readConfig()`, boolean, default `false`), and document it in `backend/.env.example`.
  - Update `PlatformAdminService` & `PlatformAdminModule` (`POST /api/v1/admin/auth/signin`):
    - If `platformAdminEmailOtpRequired === true`: issue OTP challenge and send email via `AuthEmailService`, returning `{ emailOtpRequired: true, challengeToken }`.
    - If `platformAdminEmailOtpRequired === false`: skip OTP email, issue refresh cookie + access token directly, update `lastLoginAt`, and record an audit log entry, returning `{ emailOtpRequired: false, accessToken }`.
- **Endpoints**
  - [x] `POST /api/v1/admin/auth/signin` — Supports both `{ emailOtpRequired: false, accessToken }` (direct sign-in) and `{ emailOtpRequired: true, challengeToken }` (OTP challenge).
- **Implement in Phases**
  - **Phase 1**: Add `platformAdminEmailOtpRequired` to `backend/src/config.ts` and `backend/.env.example`.
  - **Phase 2**: Update `PlatformAdminService` and `PlatformAdminModule` sign-in controller/response handling.
  - **Phase 3**: Add config/unit tests in `backend/test/foundation.test.ts` and run `typecheck`, `build`, and `npm.cmd test -w backend`.

---

# For Frontend (`frontend/app/platform-admin/`)
- **Features**
  - Update `AuthForm` in `frontend/app/platform-admin/admin-page.tsx` so `POST /api/v1/admin/auth/signin` handles:
    - `emailOtpRequired: false` (or no `challengeToken`) → redirects immediately to `/platform-admin`.
    - `emailOtpRequired: true` + `challengeToken` → displays the 6-digit verification code step (`POST /api/v1/admin/auth/mfa/challenge`).
- **Pages**
  - [x] `frontend/app/platform-admin/login/page.tsx` (`admin-page.tsx`) — Handle both direct sign-in and OTP challenge responses seamlessly.
- **Implement in Phases**
  - **Phase 1**: Update `AuthForm` sign-in branch in `frontend/app/platform-admin/admin-page.tsx`.
  - **Phase 2**: Update Playwright E2E coverage in `tests/browser/platform-admin.spec.ts` for both direct sign-in and `PLATFORM_ADMIN_EMAIL_OTP_REQUIRED=true`.
  - **Phase 3**: Run `typecheck`, `test -w frontend`, `build -w frontend`, and promote `codex/admin-email-otp-setting` → `dev` → `production`.

---

# Implementation progress — 2026-12-17
- Drafted `PLAN-0020` documenting the reversible `PLATFORM_ADMIN_EMAIL_OTP_REQUIRED` toggle (`false` by default, `=true` restores email OTP).
- Verified in `C:/Users/jedhp/.codex/worktrees/digital-hunt-africa/dbiskillsnetwork` (`codex/admin-email-otp-setting`): `npm.cmd run typecheck`, `npm.cmd test` (backend including `platform admin email OTP is off by default and can be enabled independently`, and `40/40` frontend tests), `npm.cmd run build -w backend`, and `npm.cmd run build -w frontend` (`42/42` routes) all passed.

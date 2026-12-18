# Plan id
PLAN-0021

# Title
Platform Admin Talents Directory (`/platform-admin/talents`) & Read-Only Reporting Role

# Status
COMPLETED

# Created at
2026-12-18

# Updated at
2026-12-18

# Owner
Jed (Full-Stack — `backend/` & `frontend/app/platform-admin/`)

# Related plan
`PLAN-0013`, `PLAN-0016`, `PLAN-0018`, `PLAN-0020`

# Affected repos
`backend/` (`schema.ts`, `platform-admin/`, `sponsorships/`), `frontend/app/platform-admin/`

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — Sponsor Liaison / Executive Reporting Access Without Write Risk:**
> A DBI stakeholder or donor-relations officer needs to log into `/platform-admin` to check overall platform KPIs, review how many trainees are enrolled, see which courses each trainee is taking (course codes/titles & count), and see which sponsor is funding them—without risking accidental changes to CAC approvals, payment confirmations, or user accounts.
>
> With this plan:
> 1. A new **Talents** page (`/platform-admin/talents`) shows a searchable, filterable table of all Talent accounts alongside their enrolled **course count**, **course codes/titles**, and **linked sponsor(s)**.
> 2. A new **`SPONSOR_REPORTER`** (read-only reporting) role is added to `platform_admins` so `SUPER_ADMIN` can invite read-only observers who only see **Overview**, **Sponsorships** (read-only), and **Talents** (read-only).

---

# Summary
Add a dedicated **Talents** operational view (`/platform-admin/talents`) backed by `GET /api/v1/admin/talents`, and introduce a 3rd, read-only `platform_admin_role` (**`SPONSOR_REPORTER`**) scoped strictly to **Overview**, **Sponsorships (read-only)**, and **Talents (read-only)**.

## Current Platform Admin Access Levels (Baseline)
1. **`DBI_ADMIN`** *(Operations)*: Full access to Overview, Organization Verifications, RPL Verifications, Categories, Programs & Cohorts, Sponsorships (create, confirm payment, nominate/update candidates, visibility, showcase), Opportunities, and User lookup/management. Blocked from Admin Accounts and Audit Log.
2. **`SUPER_ADMIN`** *(Full Governance + Operations)*: Everything `DBI_ADMIN` can do, plus Admin Accounts (invite, change role, activate/deactivate, reset links) and Audit Log.

---

# For Backend API
- **Schema (`0015_*.sql` or next sequential migration)**
  - Add `'SPONSOR_REPORTER'` to `platform_admin_role` PostgreSQL enum (`ALTER TYPE platform_admin_role ADD VALUE 'SPONSOR_REPORTER'`).
- **Role Guards (`platform-admin.module.ts` & admin controllers)**
  - Keep `IsolatedAdminGuard` for `DBI_ADMIN` and `SUPER_ADMIN` write/operational endpoints.
  - Allow `SPONSOR_REPORTER` **only** on:
    - `GET /api/v1/admin/auth/me`
    - `GET /api/v1/admin/overview`
    - `GET /api/v1/admin/talents`
    - `GET /api/v1/admin/sponsorships`, `GET /api/v1/admin/sponsorships/:id`, `GET /api/v1/admin/sponsorships/:id/impact-report`, `GET /api/v1/admin/sponsorships/:id/candidates`
  - Reject `SPONSOR_REPORTER` with `403 Forbidden` on all `POST`/`PATCH`/`DELETE` routes and all non-reporting `GET` routes (`/verifications`, `/rpl-verifications`, `/admins`, `/audit-logs`, `/users`).
- **Endpoints**
  - [x] `GET /api/v1/admin/talents` — Paginated (`offset`, `limit`), searchable (`q` by name, email, `@handle`, State/LGA), filterable (`programId`, `sponsored`: `all | yes | no`) table returning for each `TALENT` user:
    - `id`, `displayName`, `email`, `handle`, `state`, `lga`, `createdAt`
    - `courseCount`: total enrolled courses
    - `courses`: array of `{ cohortId, cohortTitle, programId, programSlug, programTitle, status }`
    - `sponsors`: array of `{ sponsorshipId, sponsorName, status }`
  - [x] `POST /api/v1/admin/admins` & `PATCH /api/v1/admin/admins/:id` — Accept `'SPONSOR_REPORTER'` in `role` enum so `SUPER_ADMIN` can invite and assign the read-only role.
- **Implement in Phases**
  - **Phase 1**: Extend `platformAdminRoleEnum` with `'SPONSOR_REPORTER'`, generate migration, and update role/guard decorators.
  - **Phase 2**: Implement `GET /api/v1/admin/talents` with batched course & sponsorship joins (zero N+1 queries).
  - **Phase 3**: Add unit tests verifying `SPONSOR_REPORTER` read access on `/overview`, `/sponsorships*`, `/talents` and `403` denial on mutations, plus `talents` pagination/filtering tests.

---

# For Frontend (`frontend/app/platform-admin/`)
- **Features**
  - Add **Talents** (`/platform-admin/talents`) to the **Operations** sidebar group.
  - Role-aware navigation & UI for `SPONSOR_REPORTER`:
    - Sidebar shows **only** `Overview`, `Talents`, and `Sponsorships`.
    - On `/platform-admin/sponsorships` and `/platform-admin/sponsorships/[id]`, hide write forms (`Create sponsorship`, `Confirm payment`, `Nominate a candidate`, `Save candidate status`, `Hide/Show sponsor name`, `Publish/Unpublish showcase`) when signed in as `SPONSOR_REPORTER`.
  - Update **Admin accounts** (`/platform-admin/admins`) role dropdown to include `Sponsor reporter (Read-only)`.
- **Pages**
  - [x] `frontend/app/platform-admin/talents/page.tsx` — Dedicated Talents directory page (`<AdminPage page="talents" />`).
  - [x] `frontend/app/platform-admin/operations.tsx` & `admin-page.tsx` — `Talents` table view (Talent, Location, Course count & codes/titles, Linked Sponsors), search/filter bar, and `SPONSOR_REPORTER` read-only UI gating.
- **Implement in Phases**
  - **Phase 1**: Add `/platform-admin/talents` route, sidebar item, and `Talents` table component.
  - **Phase 2**: Gate sidebar items & write forms for `SPONSOR_REPORTER` and add role option in `AdminAccounts`.
  - **Phase 3**: Run `typecheck`, `test`, `build -w frontend`, and Playwright checks.

---

# Implementation progress — 2026-12-18
- **Schema & Migration (`0016_sudden_thor_girl.sql`)**: Added `'SPONSOR_REPORTER'` to `platform_admin_role` in `backend/src/schema.ts`.
- **Backend Guards & Endpoints**:
  - Added `canAccessAdminScope` and `ReportingAdminGuard` in `backend/src/platform-admin/platform-admin.module.ts`, allowing `SPONSOR_REPORTER` on `/admin/auth/me`, `/admin/overview`, `/admin/talents`, and read-only `/admin/sponsorships*` routes while enforcing `IsolatedAdminGuard` (`DBI_ADMIN` | `SUPER_ADMIN`) on all mutations and other operational routes.
  - Implemented `GET /api/v1/admin/talents` with `q` search, `sponsored` filter (`yes` | `no`), and batched course + sponsor lookups.
  - Updated `AuthEmailService.sendPlatformAdminInvitation` and `platformAdminInvitationEmail` to support `'SPONSOR_REPORTER'`.
- **Frontend (`/platform-admin`)**:
  - Added `/platform-admin/talents` route (`frontend/app/platform-admin/talents/page.tsx`), `Talents` directory table in `operations.tsx`, and role-gated navigation + read-only `Sponsorships` mode + invite dropdown option in `admin-page.tsx`.
- **Verification**:
  - `npm.cmd run typecheck` passed across both `@dbi/backend` and `@dbi/frontend`.
  - `npm.cmd test` passed (all backend tests including `canAccessAdminScope` + `40/40` frontend tests).
  - `npm.cmd run build -w backend` and `npm.cmd run build -w frontend` passed cleanly.

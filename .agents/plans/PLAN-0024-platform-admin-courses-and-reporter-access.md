# Plan id
PLAN-0024

# Title
Platform Admin Courses Management (`/platform-admin/courses`) & View-Only Access for Sponsor Reporters

# Status
COMPLETED

# Created at
2026-12-18

# Updated at
2026-12-18

# Owner
Jed (Full-Stack — `backend/` & `frontend/app/platform-admin/`)

# Related plan
`PLAN-0012`, `PLAN-0013`, `PLAN-0021`

# Affected repos
`backend/` (`schema.ts`, `programs/`, `opportunities/`), `frontend/app/platform-admin/`

# Approval
status: APPROVED approved_by: "Jed" approved_at: "2026-12-18"

---

# Summary
1. Renamed **"Programs & cohorts"** in Platform Admin to **"Courses"** (`/platform-admin/courses`, keeping `/platform-admin/programs` working as an alias).
2. Expanded course management so DBI Admins / Super Admins can search/filter courses, add/edit course details and cover photos (`imageUrl` with live preview), archive or delete courses safely, and delete empty cohorts.
3. Granted **`SPONSOR_REPORTER`** view-only access to **Courses** and **Opportunities** (alongside **Overview**, **Sponsorships**, and **Talents**), and added a **`Soon` / `Coming soon`** badge on **Opportunities**.

---

# Implementation Checklist
- [x] Schema & migration (`backend/drizzle/0017_luxuriant_alex_wilder.sql`) adding `image_url` (`varchar(500)`) to `programs`.
- [x] `CreateProgramDto` & `UpdateProgramDto` in `backend/src/programs/programs.dto.ts`.
- [x] `updateProgram`, `deleteProgram` (hard delete unused / soft archive referenced), and `deleteCohort` in `backend/src/programs/programs.service.ts`.
- [x] `ReportingAdminGuard` read-only access + `IsolatedAdminGuard` write separation on `AdminProgramsController` and `AdminOpportunitiesController`.
- [x] `/platform-admin/courses` route (`frontend/app/platform-admin/courses/page.tsx`) + updated sidebar, `Soon` badge on Opportunities, full Courses CRUD UI, and `SPONSOR_REPORTER` view-only gating in `admin-page.tsx` and `operations.tsx`.
- [x] Unit tests in `backend/test/programs-management.test.ts` + full `typecheck`, `test`, and workspace builds passing.

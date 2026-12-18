# Plan id
PLAN-0026

# Title
Sponsored Talents Management & Inbox-Style Bulk Matching (Talent ↔ Sponsorship)

# Status
COMPLETED

# Created at
2026-12-18

# Updated at
2026-12-18

# Owner
Jed (Full-Stack — `backend/` & `frontend/app/platform-admin/`)

# Related plan
`PLAN-0012`, `PLAN-0015`, `PLAN-0021`

# Affected repos
`backend/` (`sponsorships/`), `frontend/app/platform-admin/`

# Approval
status: APPROVED approved_by: "Jed" approved_at: "2026-12-18"

---

# Summary
Added dedicated **Sponsored Talents** management (`/platform-admin/sponsored-talents`) so DBI Admins & Super Admins can bulk-match selected talents to a specific Sponsorship (not just a Sponsor, supporting multiple sponsorships per sponsor), edit full relation details (`status`, `cohortId`, `ageBand`, `notes`), and unlink mistaken assignments (`DELETE`), while `SPONSOR_REPORTER` receives view-only access.

---

# Implementation Checklist
- [x] `BulkAddSponsoredCandidatesDto` and expanded `UpdateSponsoredCandidateDto` in `backend/src/sponsorships/sponsorships.dto.ts`.
- [x] `listAllSponsoredRelations`, `bulkAddCandidates`, expanded `updateCandidate`, and `unlinkCandidate` in `backend/src/sponsorships/sponsorships.service.ts`.
- [x] `GET /api/v1/admin/sponsorships/relations` (`ReportingAdminGuard`), `POST /api/v1/admin/sponsorships/:id/candidates/bulk`, and `DELETE /api/v1/admin/sponsorships/:id/candidates/:enrollmentId` (`IsolatedAdminGuard`) in `backend/src/sponsorships/sponsorships.controller.ts`.
- [x] `/platform-admin/sponsored-talents` route, sidebar navigation, inbox-style bulk selection UI + sticky bulk action bar, relation edit/unlink UI, and `SPONSOR_REPORTER` view-only gating in `frontend/app/platform-admin/`.
- [x] Unit tests in `backend/test/sponsored-talents.test.ts` + full `typecheck`, `test`, and workspace builds passing.

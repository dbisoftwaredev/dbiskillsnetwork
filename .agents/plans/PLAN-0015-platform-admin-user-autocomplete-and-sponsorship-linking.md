# Plan id
PLAN-0015

# Title
Platform Admin User Autocomplete & Human-Readable Sponsorship/Audit Linking

# Status
DRAFT

# Created at
2026-12-08

# Updated at
2026-12-08

# Owner
Jed (Full-Stack — `backend/` & `frontend/app/platform-admin/`)

# Related plan
`PLAN-0012`, `PLAN-0013`

# Affected repos
`backend/`, `frontend/app/platform-admin/`

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — Nominating a Sponsored Trainee Without Hunting for UUIDs:**
> Chevron or DBI Operations opens `/platform-admin/sponsorships/[id]` to link 25 Benin River trainees to an active sponsorship. Previously, the admin had to open `/platform-admin/users` in another tab, look up each trainee's raw database UUID, copy-paste it into a plain `Candidate user ID` text box, and got a `409 Conflict` error if the trainee had already enrolled in the cohort themselves.
>
> With this update, the admin types a trainee's **name, email, or state** directly into an accessible **Candidate Search / Autocomplete** field, selects the matching person from the live dropdown (`Ada Okafor · ada@example.com · Delta`), picks the cohort, and clicks **Nominate candidate**. If the trainee was already self-enrolled in that cohort without a sponsor, the backend cleanly links the sponsorship to their existing enrollment instead of failing. Elsewhere in `/platform-admin` (such as `/platform-admin/audit`), actor UUIDs are also resolved to human-readable names/emails.

---

# Summary
Eliminate crude raw-UUID inputs and raw-UUID displays in the Platform Admin console (`/platform-admin`) by:
1. Enhancing `GET /api/v1/admin/users` to support fast, bounded typeahead search (`?q=` across `email`, `displayName`, `firstName`, `surname`, `state`, `lga`, `accountType`).
2. Enhancing `POST /api/v1/sponsorships/:id/candidates` & `POST /api/v1/admin/sponsorships/:id/candidates` to accept either `userId` or `email`, and to **attach `sponsorshipId`** when the candidate already has an un-sponsored `program_enrollments` row in that cohort (returning `409` only if already linked to a sponsorship).
3. Resolving human-readable actor names/emails in `GET /api/v1/admin/audit-logs` (`actorLabel`).
4. Creating a reusable, keyboard-accessible **`UserAutocomplete`** component in `frontend/app/platform-admin/` and replacing the raw `Candidate user ID` input on `/platform-admin/sponsorships/[id]` (and keeping it reusable for future admin flows such as evaluator assignment).

---

# Audit of Crude UUID Inputs/Displays Found in `/platform-admin`
1. **`/platform-admin/sponsorships/[id]` (`operations.tsx` L352)**: `<input name="userId" required />` ("Candidate user ID") — **raw UUID entry required**. *(Primary fix)*
2. **`/platform-admin/audit` (`operations.tsx` L408)**: Renders raw `actorAdminId` / `actorUserId` UUIDs instead of actor name/email. *(Display fix)*
3. *(All other `/platform-admin` forms already use human-friendly inputs/selects: email search on `/platform-admin/users`, category checkboxes, cohort/program dropdowns, and cascading State/LGA selects.)*

---

# For Backend API
- **Features**
  - Typeahead user search (`?q=`) on `GET /api/v1/admin/users` (case-insensitive `ILIKE` match on `users.email`, `users.id::text`, `talent_profiles.handle` username, `user_profiles.display_name`, `user_profiles.first_name`, `user_profiles.surname`, `state`, `lga`, bounded to `limit <= 20`, returning `id`, `email`, `handle`, `displayName`, `accountType`, `state`, `lga`).
  - Smart candidate linking on `POST /api/v1/sponsorships/:id/candidates` and `POST /api/v1/admin/sponsorships/:id/candidates`:
    - Accept `userId` (UUID) **or** `email` (`AddSponsoredCandidateDto`).
    - If `(cohortId, userId)` already exists in `program_enrollments` with `sponsorshipId === null`, update it to attach `sponsorshipId` (and optional `ageBand`/`notes`) and audit `SPONSORED_CANDIDATE_LINKED`.
    - If `(cohortId, userId)` already has a non-null `sponsorshipId`, return `409 Conflict`.
  - Human-readable actor labels in `GET /api/v1/admin/audit-logs` (`actorName`, `actorEmail` joined from `platform_admins` / `users` + `user_profiles`).
- **Endpoints**
  - [ ] `GET /api/v1/admin/users?q=&limit=` — Typeahead-ready user lookup for `UserAutocomplete`.
  - [ ] `POST /api/v1/admin/sponsorships/:id/candidates` & `POST /api/v1/sponsorships/:id/candidates` — Accept `userId` or `email`; link un-sponsored existing cohort enrollment.
  - [ ] `GET /api/v1/admin/audit-logs` — Include resolved `actorName` and `actorEmail`.
- **Implement in Phases**
  - **Phase 1**: Update `AddSponsoredCandidateDto` and `SponsorshipService.addCandidate()` (support `email` + attach to un-sponsored enrollment).
  - **Phase 2**: Add `?q=` typeahead search to `GET /api/v1/admin/users` and actor name/email join to `GET /api/v1/admin/audit-logs`.
  - **Phase 3**: Unit tests for `addCandidate` (existing un-sponsored enrollment link vs. already-sponsored `409` conflict) and `admin/users?q=` bounded search.

---

# For Frontend (`/frontend/app/platform-admin/`)
- **Features**
  - Reusable accessible **`UserAutocomplete`** component (`role="combobox"`, debounced `fetch('/api/v1/admin/users?q=...')`, keyboard ArrowUp/ArrowDown/Enter/Escape support, selected user chip with clear/change button, and fallback `hidden` `userId` form field).
  - Replace raw `Candidate user ID` input on `/platform-admin/sponsorships/[id]` with `<UserAutocomplete />` (showing `displayName · email · state/lga`).
  - Display resolved `actorName` / `actorEmail` on `/platform-admin/audit` instead of raw UUIDs.
- **Pages**
  - [ ] `frontend/app/platform-admin/sponsorships/[id]/page.tsx` (`operations.tsx`) — Candidate autocomplete picker.
  - [ ] `frontend/app/platform-admin/audit/page.tsx` (`operations.tsx`) — Human-readable actor display.
- **Implement in Phases**
  - **Phase 1**: Build `UserAutocomplete` inside `frontend/app/platform-admin/` with scoped `.pa-shell` styling (`platform-admin.css`).
  - **Phase 2**: Wire `UserAutocomplete` into `Sponsorships` candidate nomination and update `Audit` actor rendering.
  - **Phase 3**: Verify `typecheck`, `test`, `build -w frontend`, and Playwright accessibility/keyboard selection check.

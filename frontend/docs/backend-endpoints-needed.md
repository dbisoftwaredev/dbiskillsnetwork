# Backend endpoints the frontend needs

Written 2026-12-07 from the frontend on `feat/hero-word-rotation`. For Jed (backend).

- All paths are under the API prefix `/api/v1`. The browser reaches them through the same-origin `/api/*` proxy.
- **Status** says where each endpoint stands today:
  - **Live**: exists in `backend/src` and the frontend already calls it.
  - **Planned**: named in a `PLAN-000X` file, not built yet.
  - **Proposed**: not in any plan. The frontend screen exists and fakes the data; the path and shape here are a suggestion, not a contract.
- Request and response shapes for anything not Live are what the screens use today. Swagger (`/api/docs-json`) becomes the contract once they are built.
- Where a screen keeps data in the browser (`localStorage`) or in demo mode (`frontend/lib/demo.ts`), that is noted so it is clear what has to move.

## 1. Already live (no work needed)

| Method | Path | Used by |
| --- | --- | --- |
| POST | `/auth/signup` | Sign-up |
| POST | `/auth/verify-email` | Email confirmation |
| POST | `/auth/complete-account-setup` | Choose account type |
| POST | `/auth/signin` | Sign-in |
| POST | `/auth/google`, `/auth/google/challenge` | Google sign-in (hidden in the UI until a client id is configured) |
| POST | `/auth/mfa/setup`, `/auth/mfa/verify`, `/auth/mfa/challenge` | Two-step sign-in |
| POST | `/auth/forgot-password`, `/auth/reset-password` | Password reset |
| POST | `/auth/refresh`, `/auth/signout` | Session |
| GET, PATCH | `/users/me` | Profile, dashboard gate |
| GET, PATCH | `/users/me/communication-preferences` | Privacy settings |
| GET, POST | `/organizations` | Organization onboarding and workspace |
| GET, PATCH | `/organizations/:organizationId` | Organization workspace |
| GET | `/organizations/:organizationId/members` | Team list |
| POST | `/organizations/:organizationId/members/invite` | Invite a member |
| DELETE | `/organizations/:organizationId/members/:userId` | Remove a member |
| POST | `/organizations/invitations/accept` | Accept an invitation |
| POST | `/organizations/:organizationId/verification/submit` | Submit for verification |
| GET | `/admin/organizations/verifications` | Admin queue |
| PATCH | `/admin/organizations/:organizationId/verification/decide` | Admin decision |

## 2. Needed: complete your profile (`/onboarding/talent`)

The form collects more than `PATCH /users/me` accepts. Today the API rejects unknown fields, so the frontend sends only the full name, state of residence and goal answers, and keeps the rest in the browser.

| Method | Path | Status | Change |
| --- | --- | --- | --- |
| PATCH | `/users/me` (or `/talent/profile/me` from PLAN-0002) | Live, needs new fields | Accept the fields below |
| GET | `/users/me` | Live, needs new fields | Return the same fields under `profile` |

New fields:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `firstName` | string, max 38 | yes | |
| `otherNames` | string, max 38 | no | |
| `surname` | string, max 38 | yes | |
| `dateOfBirth` | `YYYY-MM-DD` | yes | Frontend currently requires age 16 or over; the real rule is undecided |
| `gender` | `FEMALE` \| `MALE` | yes | |
| `maritalStatus` | `SINGLE` \| `MARRIED` \| `DIVORCED` \| `SEPARATED` \| `WIDOWED` | yes | Option list is a frontend assumption |
| `stateOfOrigin` | state name | yes | Must be one of the 37 |
| `lgaOfOrigin` | LGA name | yes | Must belong to `stateOfOrigin` |
| `stateOfResidence` | state name | yes | Replaces free-text `location` on this form |

- `displayName` can be derived as first name, other names, surname.
- The dashboard opens only when name, goal and target role are set. A server-side `profile.complete: boolean` would let the frontend stop computing this itself.
- These are personal data. They must never appear in public profile output, and collecting them needs the privacy/legal review listed in `AGENTS.md` section 7.

### States and local governments

| Method | Path | Status | Response |
| --- | --- | --- | --- |
| GET | `/geo/states` | Built in the frontend (Next.js route, not under `/api`) | `{ states: [{ id: "akwa-ibom", name: "Akwa Ibom" }] }` |
| GET | `/geo/states/:id/lgas` | Built in the frontend | `{ state: "Akwa Ibom", lgas: ["Abak", ...] }`, 404 for an unknown state |

No backend work is required for the dropdowns. The backend does need the same list (`frontend/lib/nigeria.ts`, 37 states, 774 LGAs) to validate `stateOfOrigin`, `lgaOfOrigin` and `stateOfResidence`. If the backend takes ownership of the list, the frontend routes can be dropped and pointed at the API.

## 3. Needed: credentials and verification (`/talent/credentials`)

Everything on this screen is stored in the browser today. A credential is a role, certification, skill or achievement that stays hidden until verified.

Flow the screen implements:
- With a certificate: upload or link the certificate, pass a short quiz (3 questions, pass mark 2), then wait for a human review. Status goes `TEST_DUE` → `IN_REVIEW` → `VERIFIED`.
- Without a certificate: pass a skills test (5 questions, pass mark 4). Status goes `TEST_DUE` → `VERIFIED`.
- A failed attempt stays `TEST_DUE` with a note. Whether retries are limited is undecided.

| Method | Path | Status | Purpose |
| --- | --- | --- | --- |
| GET | `/passport/credentials` | Planned (PLAN-0002) | List my credentials with status |
| POST | `/passport/credentials` | Planned (PLAN-0002) | Add one. Body: `type` (`ROLE` \| `CERTIFICATION` \| `SKILL` \| `ACHIEVEMENT`), `title`, `issuer`, `year`, `route` (`CERTIFICATE` \| `TEST`), `evidenceUrl?` |
| DELETE | `/passport/credentials/:id` | Proposed | Remove one of my credentials |
| POST | `/passport/credentials/:id/evidence` | Proposed | Attach the certificate file. See the storage note below |
| POST | `/assessments/:id/start` | Planned (PLAN-0003) | Start the quiz or test for a credential; returns a session and its questions |
| POST | `/assessments/sessions/:sessionId/answers` | Planned (PLAN-0003) | Save answers |
| POST | `/assessments/sessions/:sessionId/submit` | Planned (PLAN-0003) | Submit for grading |
| GET | `/assessments/sessions/:sessionId/result` | Planned (PLAN-0003) | Score, pass or fail, and the credential's new status |
| GET | `/assessments` | Planned (PLAN-0003) | Available diagnostics |
| POST | `/evaluator/sessions/:sessionId/grade`, `/finalize` | Planned (PLAN-0003) | The human check that moves `IN_REVIEW` to `VERIFIED` |

Each credential in a response needs: `id`, `type`, `title`, `issuer`, `year`, `status`, `route`, `verifiedBy` (when verified), `note` (when a test was failed), and which assessment to take next.

Notes:
- **Link between a credential and its assessment is missing from the plans.** The screen needs to know which assessment verifies a given credential. Either `POST /passport/credentials` returns an `assessmentId`, or add `POST /passport/credentials/:id/assessment` (Proposed).
- **File upload conflicts with a Pilot rule.** `AGENTS.md` bars object storage (S3/MinIO) during the Pilot. Until that is decided, the certificate route can work with `evidenceUrl` only.
- Correct answers must stay on the server. The frontend currently grades the quiz itself, which is only acceptable for the prototype.

## 4. Needed: public profile (`/league/:handle`) and sharing (`/talent/profile`)

The public page shows a sample profile today. It must only ever return verified records and no contact details.

| Method | Path | Status | Purpose |
| --- | --- | --- | --- |
| GET | `/passport/public/:handle` | Planned (PLAN-0002) | Public profile. No sign-in required |
| GET | `/passport/me` | Planned (PLAN-0002) | My handle, visibility and records |
| PATCH | `/passport/visibility` | Planned (PLAN-0002) | `PRIVATE` \| `EMPLOYERS_ONLY` \| `PUBLIC` |
| POST | `/passport/share-links`, `/passport/share-links/:id/revoke` | Planned (PLAN-0002) | Share links |
| POST, DELETE | `/passport/skills`, `/passport/skills/:id` | Planned (PLAN-0002) | Declared skills |
| GET | `/taxonomy/skills` | Planned (PLAN-0002) | Skill search |

`GET /passport/public/:handle` needs to return: `handle`, `displayName`, `headline` (target role), `location` (state of residence only), and the verified credentials grouped by type with `title`, `issuer`, `year`, `verifiedBy`. A handle that is private or unknown should answer 404.

The frontend currently builds the handle from the display name. The backend should own it and guarantee it is unique.

## 5. Needed: roadmap (`/talent/roadmap`) and courses (`/talent/courses`)

Both use sample data from `frontend/lib/journey.ts`. The roadmap has five stages built from the target role: three learning stages, then verify, then share.

| Method | Path | Status | Purpose |
| --- | --- | --- | --- |
| GET | `/careergps/learning-path` | Planned (PLAN-0004) | Stages for my target role, each with its courses and state (`done` \| `current` \| `locked`) |
| GET | `/learning/courses` | Planned (PLAN-0004) | Course catalogue. Filters used by the screen: pathway, search text |
| GET | `/learning/enrolments` | Proposed | Courses I have enrolled in or applied to |
| POST | `/learning/courses/:id/enrol` | Proposed | Open-entry courses |
| POST | `/learning/courses/:id/apply` | Proposed | Selective courses |

A course needs: `id`, `title`, `provider`, `pathway`, `level`, `hours`, `format`, `entry` (`ENROL` \| `APPLY`), `sponsored`, and my state (`none` \| `enrolled` \| `applied`).

**Scope conflict to resolve:** these are PLAN-0004 (Track B, after the Pilot), and `AGENTS.md` says Track B features must not be pulled into Pilot branches. The screens exist as prototypes. Someone needs to decide whether a thin version ships in the Pilot or the screens stay on sample data until Track B.

## 6. Needed: opportunities (`/talent/opportunities`, marked "Soon" in the menu)

| Method | Path | Status | Purpose |
| --- | --- | --- | --- |
| GET | `/opportunities` | Planned (PLAN-0003) | Open roles, with `applied` for the signed-in person |
| POST | `/opportunities/:id/apply` | Planned (PLAN-0003) | One-click free application |
| POST | `/opportunities` | Planned (PLAN-0003) | Verified employer posts a role |
| GET | `/employer/opportunities/:id/applicants` | Planned (PLAN-0003) | Employer shortlist |

## 7. Needed: landing page readiness check

| Method | Path | Status | Purpose |
| --- | --- | --- | --- |
| POST | `/public/career-readiness-explorer` | Planned (PLAN-0002) | Readiness result for a chosen role, before sign-up |
| POST | `/public/career-readiness-explorer/redeem` | Planned (PLAN-0002) | Carry that result into a new account |

The landing page's "readiness check" and its 58% example tile are static today.

## Suggested order

1. Profile fields on `/users/me` (section 2). Smallest change, and real personal data is otherwise stuck in the browser.
2. Public profile and passport read endpoints (section 4).
3. Credentials and assessment sessions (section 3). The largest piece; needs the credential-to-assessment link and the file-upload decision first.
4. Opportunities (section 6).
5. Roadmap and courses (section 5), once the Track B question is answered.

## Open decisions

- Minimum age, and the final marital-status options.
- Whether certificate files are uploaded during the Pilot or only linked.
- Whether failed tests can be retried immediately and how many times.
- Whether the roadmap and course endpoints (PLAN-0004) get a Pilot version.
- Who owns the states and LGA list: frontend (as now) or backend.

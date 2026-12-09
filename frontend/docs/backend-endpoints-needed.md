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
| GET | `/api/v1/locations/states` | Live in the backend; used by the profile form since 2026-12-08 | `{ total, states: [{ code, name, lgaCount, lgas: [...] }] }` |

The frontend `/geo/states` routes were removed on 2026-12-08. The form reads the backend list, which is also the list the API validates `stateOfOrigin`, `lgaOfOrigin` and `stateOfResidence` against. `frontend/lib/nigeria.ts` remains only as the local demo's copy.

## 3. Credentials (`/talent/credentials`): live since 2026-12-09

The screen reads `GET /passport/me` (skills and certificates) and `GET /taxonomy/skills`, and writes with fetch():

| Method | Path | Used for |
| --- | --- | --- |
| POST | `/passport/skills` | Add a declared skill: `{ skillId, evidenceNote? }` |
| DELETE | `/passport/skills/:id` | Remove an unverified skill |
| POST | `/storage/presign-upload` | `{ purpose: 'rpl-credential', filename, contentType, sizeBytes }`, then the browser PUTs the file to `uploadUrl` |
| POST | `/passport/credentials` | `{ title, issuer, qualificationCode?, issueDate? (YYYY-MM), documentName, documentSha256, objectKey?, mappedSkillIds }` |
| DELETE | `/passport/credentials/:id` | Remove a certificate that is not approved |

Status on screen: a certificate is `PENDING` → "In review", `APPROVED` → "Verified", `REJECTED` → "Not verified" with the reason. A skill is "Verified" when its `evidenceTier` is `VERIFIED`, "In review" while a pending certificate covers it, otherwise "Not verified".

Still needed:
- **Bucket CORS.** The browser uploads straight to the presigned URL, so the `uploads` bucket must allow `PUT` with a `content-type` header from the frontend origins (staging and production). Not verified against the real bucket.
- When `presign-upload` answers 503 (storage not configured) the certificate is still sent with its SHA-256 and no `objectKey`, so reviewers will have no file to open.
- **Skills tests and quizzes (PLAN-0003).** The prototype's quiz and test routes were removed because no assessment endpoints exist. When `/assessments/*` ships, the "Not verified" state is where a test would be offered.

## 4. Public profile (`/league/:handle`) and sharing (`/talent/profile`): live since 2026-12-09

| Method | Path | Used for |
| --- | --- | --- |
| GET | `/passport/me` | Handle, visibility and what is verified (owner preview, Home card) |
| PATCH | `/passport/visibility` | "Who can open your link": `PRIVATE` \| `EMPLOYERS_ONLY` \| `PUBLIC` |
| GET | `/passport/public/:handle` | The public page, read on the server with the visitor's token when signed in. 403 shows "This profile is private"; 404 is a not-found page |

The handle now comes from the backend. The public response carries skills only, so an approved certificate shows on the public page through the skills it verified (with `verifiedLabel`), not as a certificate entry.

## 5. Courses (`/talent/courses`) and roadmap (`/talent/roadmap`): live since 2026-12-09

| Method | Path | Used for |
| --- | --- | --- |
| GET | `/programs` | The catalogue: categories, level and cohorts |
| GET | `/talent/courses/me` | Which cohorts I am enrolled in |
| POST | `/talent/courses/:cohortId/enroll` | "Enrol now" (active cohort) or "Join the next cohort" (upcoming), body `{}` |

There is no roadmap endpoint. The roadmap is worked out in the frontend (`frontend/lib/journey.ts`): the target role picks a pathway, the courses whose category names match that pathway become up to three learning stages (in `/programs` order), then "Get verified" and "Get found". A stage is done once the person is enrolled in its course. If CareerGPS (PLAN-0004) later provides `/careergps/learning-path`, the screen should switch to it.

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

1. Bucket CORS for certificate uploads (section 3).
2. Assessment sessions (PLAN-0003), so a skill can be verified by a test as well as a certificate.
3. Opportunities (section 6).

## Open decisions

- Minimum age, and the final marital-status options.
- Whether failed tests can be retried immediately and how many times.
- Who owns the states and LGA list: frontend (as now) or backend.

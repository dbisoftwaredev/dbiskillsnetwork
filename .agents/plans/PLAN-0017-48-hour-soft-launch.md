# Plan id
PLAN-0017

# Title
48-hour soft launch for remaining live portal flows

# Status
DRAFT

# Created at
2026-12-08

# Updated at
2026-12-08

# Owner
Kate (portal frontend), Jed (backend contracts and release), DBI Operations (acceptance)

# Related plan
[48-hour launch brief](../../docs/Digital_Stem_League_Status_and_48hr_Plan_2026-12-08.docx), PLAN-0001, PLAN-0002, PLAN-0003, PLAN-0012, and PLAN-0013

# Affected repos
Digital Stem League, `frontend/` and `backend/`, including Platform Admin and verified opportunity creator workflows

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example
A new trainee verifies their email, completes onboarding, and requests a seat in a real cohort. DBI approves the request and the trainee receives instructions for an externally delivered course. The trainee applies for an opportunity, receives a response from its creator, and submits evidence for a credential. A sponsor pledges support for a program, DBI records the payment confirmation, and the public Legacy of Traditions showcase displays approved impact figures. When DBI approves the trainee's credential, it appears on their public Passport only if eligible for public display.

# Summary
Target a limited soft launch by Thursday, 10 December 2026. Replace sample data on Courses, Credentials, and Public Profile. Add the talent Opportunities page and sponsor-facing pledge and showcase views. Keep the current frontend design and revise the API contracts for manual credential verification, two-sided opportunity application management, and approval-based course enrollment. Validate these release gates before confirming what can ship in the 48-hour window.

Jed confirmed that Brevo OTP sign-in works with the seeded DBI Super Admin. Carry that result into release evidence. New-user verification email delivery and activation still need a separate check. Baseline review used `origin/dev` at `65dee46` and `origin/production` at `fd66d30`.

# For Backend API

## Hours 0–4 | Jed
- [ ] Publish the dev or staging Swagger contract for Kate. Confirm the contract covers the flows below, including request bodies, permissions, and failures.
- [ ] Use a controlled inbox to verify that `POST /api/v1/auth/signup` sends an email through Brevo and that its link completes `POST /api/v1/auth/verify-email`. Confirm onboarding opens after activation. Use the existing Super Admin session to open a protected admin queue.
- [ ] Confirm the demo cohorts are open for enrollment, at least one opportunity can accept applications, and a controlled sponsor account has the expected permissions.

## API baseline and planned changes
| Flow | API contract |
| --- | --- |
| Courses | `GET /api/v1/programs`, `GET /api/v1/talent/courses/me`, `POST /api/v1/talent/courses/:cohortId/enroll` currently enrolls directly. Revise the contract to submit a request and add admin review, decision and export endpoints. |
| Credentials and public Passport | `GET/POST /api/v1/passport/credentials`, `GET /api/v1/passport/public/:handle`. Use the storage presign flow for required evidence. Extend DBI review, RPL decisions, and Passport visibility and lifecycle contracts as needed. |
| Opportunities | `GET /api/v1/opportunities`, `POST /api/v1/opportunities/:id/apply`, `GET /api/v1/opportunities/applications/me` for persisted status. Add creator status and response actions, trainee withdrawal and information response, and notifications. |
| Platform Admin sponsorship creation (proposed) | `POST /api/v1/admin/sponsorships` records a pledge on behalf of a named sponsor and attributes the creation to the signed-in admin. `PATCH /api/v1/admin/sponsorships/:id/showcase` publishes or unpublishes a confirmed pledge. |
| Sponsorship | `POST /api/v1/sponsorships`, `GET /api/v1/sponsorships/showcase`, `GET /api/v1/sponsorships/:id/impact-report` for authorized users, and `PATCH /api/v1/admin/sponsorships/:id/confirm-payment` |

During hours 4–28, Jed implements the revised backend contracts and adds regression tests. Kate integrates against the agreed Swagger contract. Jed owns Platform Admin and creator authorization and coordinates the operational screens.

## Credentials, RPL and the Digital Skills Passport | Jed and DBI Operations

- [ ] Keep skills, qualifications, certifications and professional experience in the trainee's private profile without an arbitrary item cap. Require a certificate or other appropriate documentary evidence when the trainee submits a credential for DBI verification.
- [ ] Give authorized DBI reviewers a queue to inspect private evidence, request more evidence, approve or reject with a reason, and capture authenticity, ownership, validity and competency coverage. Let the trainee respond with additional evidence and see the decision.
- [ ] Record the verified competencies and verification method. For RPL, the reviewer maps the credential to competencies it adequately covers. A verified CCNA can satisfy relevant networking competencies. Partial coverage can require an additional assessment. A certification does not establish unrelated skills or years of practical experience.
- [ ] Allow trainees to choose which verified credentials to publish. Show only eligible verified entries in the verified sections of the public profile and Passport. Include credential name, issuer, verified skills or competencies, verification status, issue and expiry dates where applicable, DBI verification date and method (RPL or DBI assessment). Exclude expired, revoked or invalidated credentials from actively valid claims. Keep evidence files accessible only to the owner and authorized verification staff.

## Opportunity applications | Jed and verified opportunity creators

- [ ] Keep applications free. Show eligibility requirements and describe submission as a request for consideration. Persist application history and the states Submitted, Under Review, Additional Information Required, Shortlisted, Accepted, Rejected and Withdrawn. Permit withdrawal where applicable. Prevent duplicates unless the creator explicitly enables reapplication, and preserve earlier attempts in history.
- [ ] Allow verified, authorized creators to view applications for their own opportunities, inspect permitted applicant information, update application status, request more information and send an individual response through the platform. Trainees can respond to information requests and receive feedback and status notifications. Keep creator review notes private and distinct from reasons or feedback shared with the trainee.
- [ ] Limit the creator view to evaluation information such as name, professional summary, relevant verified competencies and credentials, shared relevant experience, location at a suitable level, answers and documents submitted specifically for that opportunity. Exclude identity documents, home addresses, dates of birth, private credential evidence and unrelated profile details. Disclose contact information only when needed with appropriate notice and consent.
- [ ] Deliver basic creator review for soft launch. Schedule advanced search, sorting, filtering and competency alignment aids, bulk responses, CSV/XLSX export of permitted applicant data, and applicant statistics incrementally after launch.

## Course enrollment and administration | Jed and Platform Admin

- [ ] Change course enrollment into a request. The trainee browses eligibility and applies. An authorized Platform Admin reviews eligibility and can approve, reject or waitlist the request. Reserve a seat only on approval. Make capacity checking and seat reservation atomic, including concurrent approvals. Define how withdrawals and cancellations release seats. Preserve existing confirmed enrollments when introducing the new workflow and prevent sponsor nominations from bypassing approval or capacity.
- [ ] Track Pending Approval, Under Review, Waitlisted, Approved / Seat Reserved, Rejected, Withdrawn, Cancelled and Completed. Give trainees an owner-scoped status view, status notifications and approval instructions.
- [ ] Provide admin course and cohort management with enrollment periods, eligibility and seat counts. Provide the request queue, relevant trainee and verified competency information, individual decisions and CSV/XLSX exports for applicant and approved participant lists. Support search, sorting, filters, bulk decisions, applicant communications, seat statistics, attendance and completion as management features. Prioritize individual decisions and exports in the window.
- [ ] Courses run outside the platform. Let admins share venue, schedule, attendance instructions, and external meeting or learning links with approved trainees. Recorded completion can contribute to a Passport only after appropriate verification.

## Governance across the three workflows

- [ ] Enforce role, permission and record ownership checks. Keep sensitive data private by default and send user-facing status updates through the platform. Audit approvals, rejections, verification and status-changing decisions. Keep decision reasons for users separate from internal review notes.
- [ ] Verify forbidden cross-account and cross-organization access, duplicate and concurrent actions where relevant, and loss of eligibility or expiry. Publish revised Swagger before Kate integrates changed routes. Treat the earlier feature-branch export as a baseline for the previous contract.

## Deferred product backlog

- [ ] Private and invitation-only course discovery and enrollment for corporate, government, organization-specific and sponsored cohorts. Support expiring invitations, organization-based access, eligibility and enrollment limits. An invitation grants access to request enrollment and remains subject to eligibility, review and capacity. Outside the 48-hour launch.

## Platform Admin sponsorship creation and Legacy of Traditions | Jed
- [ ] Add **Create sponsorship** in Platform Admin. An authorized DBI admin selects whether the sponsor is an organization or individual, enters the sponsor and pledge details, and links the funded programmes. Save the sponsorship as a pledge and audit the creating admin. The admin is the recorder. The named sponsor is the funding party.
- [ ] Stop automatically creating the Legacy of Traditions showcase. Exclude the existing seeded example from public results while retaining its record. Have an authorized admin enter the real sponsorship details under Sponsorships after DBI verifies the sponsor and pledge.
- [ ] Use the existing DBI payment confirmation step after receipt is verified. Expose the admin-created record in the public showcase only after activation and approval to publish. Verify that the public response excludes candidate-level data. Payment confirmation records a controlled test pledge in the existing DBI workflow. Payment collection and new pledge or approval email notifications are outside this draft.

# For Frontend

## Hours 4–28 | Kate, with Jed on API support
- [ ] **Courses** (`/talent/courses`). Show live programmes, eligibility and cohorts. Use **Request Enrollment** or **Apply for Course**. Show the persisted request status, and show seat confirmation and external attendance instructions after approval. Handle closed periods and repeat requests.
- [ ] **Credentials** (`/talent/credentials`). Show private profile entries and verified credential visibility controls. Require supporting evidence for verification submissions. Show DBI review status, evidence requests, and decisions with reasons.
- [ ] **Public Passport** (`/league/[handle]`). Render eligible verified claims with issuer, competencies, status, dates and verification method. Handle missing or private profiles and expired or revoked credentials. Keep supporting evidence and sample claims out of the public view.
- [ ] **Opportunities** (`/talent/opportunities`). Add workspace navigation, live listings with eligibility, free application, and application history. Show status and notifications after reload, support withdrawal and replies to information requests, and handle closed or repeat applications.
- [ ] **Sponsorship**. Add a pledge form for signed-in, authorized sponsors and a public Legacy of Traditions showcase. Use the public showcase response for published figures from the admin-managed sponsorship. Keep candidate records and restricted reports behind the existing authorization checks.
- [ ] **Operational screens** (Jed). Add or extend the Platform Admin enrollment and credential queues, participant exports, and the verified opportunity creator review and response screen.
- [ ] Use same-origin REST requests and the current design system. Cover loading, empty, error, and permission states and add focused automated tests for each changed flow.

# Release acceptance

## Hours 28–40 | Jed and DBI Operations
- [ ] On the `dev` deployment or staging, record evidence for signup email and activation, and onboarding. Submit a course request as a trainee and see its status after reload. As Platform Admin, approve or reject it, verify that only an approval reserves a seat, test the last-seat race, export a participant list, and verify the trainee receives the decision and external course details.
- [ ] Apply for an opportunity for free and reload to verify persistence. As a verified creator, access the application, review only permitted data, update its status and send a response. Verify the trainee sees the new status and receives its notification. Check duplicate application and cross-creator access.
- [ ] Submit a credential with private evidence, request more information, and record a reasoned RPL decision with mapped competencies. Verify that only eligible verified claims, with the required metadata, appear after the trainee makes them public. Check access to evidence, a private profile, an unknown handle, and expired or revoked claims.
- [ ] Submit a test pledge and create a separate pledge in Platform Admin on behalf of a test sponsor. Verify who created it, confirm payment through the existing DBI workflow, and verify only the approved admin-created record can replace the seeded showcase. Verify the audit entry and authorized impact report. Check the public showcase and verify a different sponsor cannot access the test pledge's restricted report.
- [ ] Attach the existing Super Admin OTP result and record the environment, revision, tester, and evidence for each accepted flow.

## Hours 40–48 | Jed and DBI Operations
- [ ] Fix release blockers and rerun the affected flows. Run `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, and `npm.cmd run test:browser`.
- [ ] Promote verified changes through `dev` to `production`, then check health, the portal proxy, and the released routes. Keep failed or unverified flows out of launch scope and record the owner and follow-up for each.

# Implementation progress — 2026-12-08
Drafted from the 48-hour launch brief. Approval is pending.

# Implementation progress — 2026-12-08
Backend code implemented locally on codex/plan-0017-backend from dev at 93bff80. Admin pledge creation, payment-gated publication, suppression of the seeded showcase, and owner-scoped application readback passed local tests. The backend suite passed 36/36, typecheck and build passed, and OpenAPI export was verified. No migration applies. Commit, deployment, live signup email, staging data and DBI Operations walkthrough remain pending.

# Requirements revision — 2026-12-08
Incorporated the supplied functional clarifications. The earlier local implementation and OpenAPI export predate the revised enrollment, application and RPL contracts. The revised plan remains DRAFT.

# Jed's implementation progress — 2026-12-08
Implemented the launch APIs and Platform Admin controls on codex/plan-0017-backend at 9359e1e09df49e47b0cad3b5de9e41e9fc280d78. Migration 0013_plan_0017_workflows passed fresh and populated-upgrade checks in disposable PostgreSQL. Tested preservation of legacy enrollment and application records, final-seat approval, participant export data, creator authorization and responses, and private RPL publication. Backend tests passed 39/39, frontend tests 29/29, browser tests 24/24, and workspace typecheck and builds passed. Exported the revised OpenAPI document for Kate. Staging migration and DBI Operations acceptance are pending, as are live new-user Brevo activation and publication of a verified Legacy of Traditions pledge. The plan remains DRAFT.

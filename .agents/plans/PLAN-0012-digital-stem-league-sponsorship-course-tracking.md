# Plan id
PLAN-0012

# Title
Digital Stem League Soft Launch: Categories (Telecomms, Tech & ICT), Courses, Opportunities, Trainee Tracking & Sponsorship Impact Ledger

# Status
DRAFT

# Created at
2026-12-07

# Updated at
2026-12-07

# Owner
JED (Backend) & KATE (Frontend)

# Related plan
PLAN-0001 (Identity & Orgs), PLAN-0002 (Skills Passport), PLAN-0003 (Pilot Employer Shortlist), PLAN-0005 (Sponsored Cohorts & Opportunities), PLAN-0011 (Nigeria State & LGA Capture)

# Affected repos
c:\laragon\www\dbiskillsnetwork
- Backend: `/backend` (`CategoriesModule`, `ProgramsModule`, `OpportunitiesModule`, `SponsorshipModule`, `schema.ts` migration)
- Frontend: `/frontend` (Digital Stem League branding, Category-filtered Courses & Opportunities, `/talent` course tracking & upcoming schedules, `/sponsor` direct sponsorship & Legacy of Traditions showcase, `/admin/categories`, `/admin/sponsorships`)

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)

> **The Scenario: Legacy of Traditions' Benin River Sponsorship & Youth Trainee Tracking**
>
> *Legacy of Traditions wants to sponsor 200 youths in Benin River across 2 DBI digital/STEM training programs. In Nigeria, corporate and community sponsors worry about trust and transparency—they need proof of how much was paid, which exact programs ran, where they happened, the age range of beneficiaries, and measurable outcomes. Meanwhile, trainees onboarding into the **Digital Stem League** portal need a clear profile showing the courses they have already taken and instant visibility (plus alerts) when upcoming courses open with a confirmed date and location.*

**How This Plan Fixes It:**
1. Rebrands the user-facing portal as **Digital Stem League** while keeping core backend contracts intact.
2. Adds **Program & Course Catalog + Trainee Enrollment Tracking** so every onboarded trainee sees courses taken, completion status, and upcoming courses with confirmed **dates and locations** (plus opt-in notifications).
3. Adds a **Direct Sponsorship & Impact Ledger**: organizations or individuals can pledge/sponsor programs directly through DBI (with DBI Admin payment confirmation / future payment-gateway hook, honoring `CROSS_PLAN_CONTRACTS.md` finance-review boundaries) and view transparent impact reports (*Sponsor → Amount → X Programs → Y Locations → Beneficiary Count, Age Range & Outcomes*).
4. Seeds **Legacy of Traditions** (*2 programs in Benin River, 200 beneficiaries, age-range & impact tracking*) as the first live showcase report.

---

# Summary

Driven by PDBI / Mr. Nwanze's **this-week soft launch** mandate for **Digital Stem League**, this plan delivers a focused **Categories + Courses + Opportunities + Sponsorship** launch slice:
1. **Digital Stem League Branding**: Update user-facing portal titles, copy, and metadata from *DBI Skills Network* to **Digital Stem League** (preserving the 5-color design tokens `#10263B`, `#128F8A`, `#64DCD1`, `#F2F5FA`, `#D9AB60`).
2. **Seeded Telecomms, Tech & ICT Categories + Admin Management**:
   - Seed initial `categories` across `TELECOMMS` (*Fibre Optics & Transmission*, *RF / 4G / 5G & RAN*, *Tower Rigging & Telecom Power*, *Satellite & Microwave Backhaul*), `TECH` (*Software & Web Engineering*, *Cloud & DevOps*, *Cybersecurity & SOC*, *Data Analytics & Applied AI*), and `ICT` (*IP Networking & NOC*, *Digital Literacy & Workplace ICT*, *IT Support & Infrastructure*, *Enterprise Systems & Governance*).
   - Platform Admins (`DBI_ADMIN` / `SUPER_ADMIN` with MFA) can add and manage additional categories via `/api/v1/admin/categories`.
3. **Multi-Category Courses & Upcoming Cohort Schedules**:
   - Each Course/Program (`programs`) can belong to **several categories** (`program_categories` many-to-many join table) and has scheduled cohorts (`program_cohorts`) with `status` (`UPCOMING` | `ACTIVE` | `COMPLETED`), `startDate`, `endDate`, `state`, `lga`, `venue`, and `capacity`.
   - Trainee enrollments (`program_enrollments`) track courses taken (`ENROLLED` | `IN_PROGRESS` | `COMPLETED`) and surface upcoming scheduled courses with date & location.
4. **Multi-Category Opportunities & Free 1-Click Apply**:
   - Each Opportunity (`opportunities`: jobs, internships, apprenticeships, sponsored cohort placements) can belong to **several categories** (`opportunity_categories` many-to-many join table), filterable by `?category=`, `?sector=`, `?state=`, `?lga=`, and `?type=`.
   - Verified employers and DBI Admins publish opportunities; talents apply free in 1 click with explicit disclosure consent.
5. **Direct Sponsorship Portal, Candidate/Course Management & Impact Reporting (Trust Ledger + Legacy of Traditions Showcase)**:
   - Organizations or individuals submit direct DBI sponsorship commitments (`sponsorships`) linked to funded Courses/Opportunities and target locations, confirmed by DBI Admin (`PATCH /api/v1/admin/sponsorships/:id/confirm-payment`).
   - **Sponsor & Platform Admin Management**: Sponsoring organizations (authorized members) and Platform Admins (`DBI_ADMIN` / `SUPER_ADMIN`) can **view and manage the courses and candidates they sponsor** (enroll/assign candidates, update cohort progress, and review outcomes).
   - **Candidate Sponsor Visibility (`sponsorVisibilityEnabled`, default `true`)**: Candidates can see their sponsors on their course/profile views by default (`"Sponsored by <Sponsor Name>"`), and sponsors/admins can toggle `sponsorVisibilityEnabled` off (`false`) to keep sponsorship private.
   - Seed **Legacy of Traditions** (2 programs in Benin River, 200 persons, age range & impact metrics) as the first live showcase report.

---

# For Backend API (`/backend` - NestJS)

- **Features**
  - **Categories Registry (`CategoriesModule`)**: Seeded Telecomms, Tech, and ICT categories + Platform Admin CRUD (`DBI_ADMIN` / `SUPER_ADMIN` with MFA) to add/update categories anytime.
  - **Multi-Category Courses & Cohort Schedule Service (`ProgramsModule`)**: Manage DBI courses/programs (each tagged with one or more `categories` via `program_categories`) and scheduled cohorts (with date, state, LGA, and venue) plus trainee enrollment tracking.
  - **Multi-Category Opportunities Service (`OpportunitiesModule`)**: Publish jobs/internships/apprenticeships/sponsored seats (each tagged with one or more `categories` via `opportunity_categories`), filterable by category/sector/location, with free 1-click talent application.
  - **Sponsorship & Impact Ledger Service (`SponsorshipModule`)**: Record direct DBI sponsorships, admin payment verification, beneficiary linkage (with age-band capture), **sponsor/admin management of sponsored courses and candidates**, **candidate-facing sponsor visibility (`sponsorVisibilityEnabled`, default `true`)**, and aggregate impact reports.
- **Endpoints**
  - `[ ]` `GET /api/v1/categories` - Public: list active categories (`?sector=TELECOMMS|TECH|ICT`).
  - `[ ]` `POST /api/v1/admin/categories` & `PATCH /api/v1/admin/categories/:id` - Platform Admin (MFA required): create or update categories in Telecomms, Tech, ICT, or new sectors.
  - `[ ]` `GET /api/v1/programs` - Public: list DBI courses/programs with their attached `categories[]` and upcoming/active cohorts (`?category=`, `?sector=`, `?state=`, `?lga=`, `?status=`).
  - `[ ]` `POST /api/v1/admin/programs` - Platform Admin: create/update a course with multiple `categoryIds[]` and schedule cohorts.
  - `[ ]` `GET /api/v1/talent/courses/me` & `POST /api/v1/talent/courses/:cohortId/enroll` - Authenticated talent: list courses taken (including sponsor attribution when `sponsorVisibilityEnabled` is `true`, defaulting to `true`) and enroll in upcoming scheduled cohorts.
  - `[ ]` `GET /api/v1/talent/sponsors/me` - Authenticated talent: view active/past sponsors funding their courses when `sponsorVisibilityEnabled` is `true` (default `true`).
  - `[ ]` `GET /api/v1/opportunities` - Public/Authenticated: list opportunities with attached `categories[]` (`?category=`, `?sector=`, `?state=`, `?lga=`, `?type=`).
  - `[ ]` `POST /api/v1/opportunities` - Verified Employer or Platform Admin: publish an opportunity tagged with multiple `categoryIds[]`.
  - `[ ]` `POST /api/v1/opportunities/:id/apply` & `GET /api/v1/employer/opportunities/:id/applicants` - Free 1-click apply (with candidate consent) and verified-employer applicant shortlist view.
  - `[ ]` `POST /api/v1/sponsorships`, `GET /api/v1/sponsorships/showcase`, `GET /api/v1/sponsorships/:id/impact-report`, & `PATCH /api/v1/admin/sponsorships/:id/confirm-payment` - Direct DBI sponsorship intake (with `sponsorVisibilityEnabled` defaulting to `true`), **Legacy of Traditions** showcase, impact report, and admin payment confirmation.
  - `[ ]` `GET /api/v1/sponsorships/:id/candidates`, `POST /api/v1/sponsorships/:id/candidates`, `PATCH /api/v1/sponsorships/:id/candidates/:enrollmentId`, & `PATCH /api/v1/sponsorships/:id/visibility` - Sponsoring organization / Platform Admin: view and manage candidates and courses they sponsor, and toggle `sponsorVisibilityEnabled` (`true` by default).
- **Implement in Phases**
  - **Phase 1**: Drizzle schema (`categories`, `programs`, `program_categories`, `program_cohorts`, `program_enrollments`, `opportunities`, `opportunity_categories`, `opportunity_applications`, `sponsorships`), migration `0008`/`0009`, and Telecomms/Tech/ICT category + **Legacy of Traditions** seeds.
  - **Phase 2**: `CategoriesModule`, `ProgramsModule`, `OpportunitiesModule`, and `SponsorshipModule` endpoints, Swagger docs, and unit/policy tests.
  - **Phase 3**: Live DB migration, RBAC/privacy verification, and integration checks.

---

# For Frontend (`/frontend` - Kate's Scope)

- **Features**
  - **Digital Stem League Rebrand**: Update header, hero, metadata, and page titles to **Digital Stem League**.
  - **Multi-Category Filterable Courses & Opportunities**: Allow talents to browse Courses and Opportunities filtered by Telecomms, Tech, and ICT categories (each card displaying all its category tags).
  - **Trainee Course Tracker, Sponsor Attribution & Upcoming Schedule Feed**: On `/talent`, show *"Courses Taken"*, *"Sponsored By"* badge (when `sponsorVisibilityEnabled` is `true`), and *"Upcoming Courses (Date & Location)"* with 1-click enroll/notify.
  - **Sponsor Portal & Legacy of Traditions Showcase (`/sponsor`)**: Clean sponsorship form ("Sponsor via DBI" with `Sponsor Visibility` toggle ON by default), **Sponsored Courses & Candidates Manager** (view/add/update sponsored candidates and courses), and live Impact Report card demonstrating the **Legacy of Traditions** Benin River 200-trainee showcase.
  - **Platform Admin Category & Sponsorship Queues (`/admin/categories`, `/admin/sponsorships`)**: Add/manage categories, create multi-category courses/opportunities, and confirm direct DBI sponsorship payments.
- **Pages**
  - `[ ]` `/` - Updated **Digital Stem League** landing page + direct link to Sponsor Impact Showcase.
  - `[ ]` `/talent` - Course history tracker, upcoming courses (date & location), and multi-category Courses & Opportunities browser.
  - `[ ]` `/sponsor` - Direct sponsorship intake + **Legacy of Traditions** impact report showcase.
  - `[ ]` `/admin/categories` & `/admin/sponsorships` - Platform Admin category management and sponsorship confirmation.
- **Implement in Phases**
  - **Phase 1**: Digital Stem League branding update + `/talent` course tracking & upcoming schedule cards.
  - **Phase 2**: `/sponsor` direct sponsorship UI + Legacy of Traditions impact report view.
  - **Phase 3**: `/admin/sponsorships` + mobile-first responsive & Playwright checks.


---

# Implementation progress — 2026-12-07
- **Branch**: `feat/plan-0011-0012-locations-categories-sponsorships`
- **Backend implemented**:
  - Added Drizzle schema enums and tables (`categories`, `programs`, `program_categories`, `program_cohorts`, `opportunities`, `opportunity_categories`, `opportunity_applications`, `sponsorships`, `sponsorship_programs`, `program_enrollments`) in `backend/src/schema.ts` and generated `backend/drizzle/0008_nice_sebastian_shaw.sql`.
  - `CategoriesModule` (`backend/src/categories/`): 12 seeded categories across `TELECOMMS`, `TECH`, and `ICT` + `GET /api/v1/categories` and `POST/PATCH /api/v1/admin/categories`.
  - `ProgramsModule` (`backend/src/programs/`): multi-category courses & cohorts (including 2 seeded Benin River programs), `GET /api/v1/programs`, `POST /api/v1/admin/programs`, `GET /api/v1/talent/courses/me`, and `POST /api/v1/talent/courses/:cohortId/enroll`.
  - `OpportunitiesModule` (`backend/src/opportunities/`): multi-category opportunities, `GET/POST /api/v1/opportunities`, `POST /api/v1/opportunities/:id/apply` (free 1-click apply requiring `disclosureConsent: true`), and `GET /api/v1/employer/opportunities/:id/applicants`.
  - `SponsorshipModule` (`backend/src/sponsorships/`): seeded **Legacy of Traditions** showcase (2 Benin River programs, 200 beneficiaries, ages `18-34`, `sponsorVisibilityEnabled: true`), `POST /api/v1/sponsorships`, `GET /api/v1/sponsorships/showcase`, `GET /api/v1/sponsorships/:id/impact-report`, `PATCH /api/v1/admin/sponsorships/:id/confirm-payment`, `GET/POST /api/v1/sponsorships/:id/candidates`, `PATCH /api/v1/sponsorships/:id/candidates/:enrollmentId`, `PATCH /api/v1/sponsorships/:id/visibility`, and `GET /api/v1/talent/sponsors/me`.
- **Verification**: `npm.cmd run typecheck -w backend`, `npm.cmd run build -w backend`, and `npm.cmd test -w backend` (27/27 passing, including `test/locations-categories-sponsorship.test.ts` and `test/swagger.test.ts`).
- **Remaining before `[x]`**: Apply `0008_nice_sebastian_shaw.sql` to live PostgreSQL, run live DB integration smoke tests, and implement Digital Stem League frontend pages (Kate).

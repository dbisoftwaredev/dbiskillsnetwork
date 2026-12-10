# Plan id
PLAN-0019

# Title
Partner Workspace (Individual Sponsors & Organizations), Sponsorship Requests, Invoices/Receipts & Impact Reports

# Status
DRAFT

# Created at
2026-12-10

# Updated at
2026-12-10

# Owner
Jed (Backend & Partner Workspace Coordination) & Kate (Frontend `/auth/choose-account` & `/organization`)

# Related plan
`PLAN-0012`, `PLAN-0013`, `PLAN-0017`

# Affected repos
`backend/` (`sponsorships/`), `frontend/` (`app/auth/choose-account/`, `app/organization/`)

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — Partner Sponsorship Without Friction:**
> An individual philanthropist or corporate CSR manager signs up on Digital Stem League and selects **Partner (Individual Sponsor or Organization)** instead of **Learner**. They land directly in the **Partner Workspace** — without being forced into company CAC verification first.
>
> Right away, they open **Sponsorships → Send Sponsorship Request**, choose one or more Digital Stem League programmes, pick a target State/LGA and beneficiary count, and submit their pledge. The portal immediately issues a **DBI Invoice** (`DBI-INV-2026-<SPONSORSHIP-ID>`) with payment instructions. Once they pay DBI and a DBI Admin confirms payment in `/platform-admin/sponsorships`, the Partner sees their **Official Payment Receipt** (`DBI-RCT-2026-<SPONSORSHIP-ID>`) and **Sponsorship Impact Report** (`enrolledCount`, `completedCount`, `ageBandBreakdown` with privacy-safe `k >= 10` protection). If they are a corporate Partner who also wants to hire later, they can verify their company under the **Organization** section—while **Opportunities** is cleanly signposted as **`Soon`** in the sidebar.

---

# Summary
Reframe the organization account path as **Partner** (encompassing both **Individual Sponsors** and **Organizations**) while keeping `ORGANIZATION_REPRESENTATIVE` in PostgreSQL for zero breaking auth changes. Add backend support for listing a Partner's own sponsorships (`GET /api/v1/sponsorships/me`), generating structured **Invoice** and **Payment Receipt** numbers/records (`invoiceNumber`, `receiptNumber`, `GET /api/v1/sponsorships/:id/invoice`), and building a grouped **Partner Workspace** sidebar (`Overview`, `Sponsorships`, `Opportunities [Soon]`, `Organization`, `Account`).

---

# For Backend API

## Schema
- Add nullable unique `invoice_number` (`varchar(50)`, e.g., `DBI-INV-2026-<SPONSORSHIP-ID>`) and `receipt_number` (`varchar(50)`, e.g., `DBI-RCT-2026-<SPONSORSHIP-ID>`) columns to `sponsorships`.
- Auto-generate `invoiceNumber` on `POST /api/v1/sponsorships` and `receiptNumber` on `PATCH /api/v1/admin/sponsorships/:id/confirm-payment`.

## Endpoints
- [ ] `GET /api/v1/sponsorships/me` — List all sponsorships owned by the signed-in user (`ownerUserId === user.sub`) only for individual pledges, or belonging to an organization where they are currently an owner or admin, returning `id`, `sponsorName`, `sponsorType`, `status`, `amountNgn`, `invoiceNumber`, `receiptNumber`, `paymentReference`, `confirmedAt`, `targetState`, `targetLga`, `targetBeneficiaries`, `sponsorVisibilityEnabled`, and linked `programs`.
- [ ] `GET /api/v1/sponsorships/:id/invoice` — Return structured invoice data (when `PLEDGED`, including DBI payment instructions) or official payment receipt data (when `ACTIVE` / `COMPLETED`, including `receiptNumber`, `paymentReference`, `confirmedAt`) scoped to the sponsor owner, sponsoring organization owner or admin, or DBI Admin.
- [ ] Privacy guardrail: Unverified Partners (Individual Sponsors or unverified Organizations) can create pledges, view their own invoices/receipts, toggle `sponsorVisibilityEnabled`, and view privacy-safe aggregate impact reports (`k >= 10`), and keep candidate data out of Partner Workspace screens and payloads. Verify the existing sponsorship candidate endpoints enforce the applicable ownership, verification, role and disclosure rules server-side.

## Implement in Phases
- **Phase 1**: Add `invoice_number` & `receipt_number` to `backend/src/schema.ts` and generate the next Drizzle migration from the current dev journal.
- **Phase 2**: Implement `GET /api/v1/sponsorships/me`, `GET /api/v1/sponsorships/:id/invoice`, and auto-generated invoice/receipt numbers in `SponsorshipService`.
- **Phase 3**: Add unit tests (ownership scoping, `VERIFIED` guard for candidate PII vs. unverified Partner access to invoices/impact, invoice/receipt state transitions), verify Swagger, and run live DB migration.

---

# For Frontend (`frontend/app/auth/choose-account/` & `frontend/app/organization/`)

## Features
- **Entry Copy (`/auth/choose-account`)**: Present **Learner** vs. **Partner (Individual Sponsor or Organization)**. Do **not** force Individual Sponsors into `/onboarding/organization` when `organizations.length === 0`; let them land directly in the **Partner Workspace** with **Sponsorships** unlocked immediately.
- **Grouped Partner Sidebar Menu**:
  - **Overview**: `Dashboard` (`/organization`) — partner summary + optional *"Register / Verify an Organization"* card when no verified org exists.
  - **Sponsorships** *(Live — no verification required)*:
    - `My Sponsorships & Invoices` (`/organization/sponsorships`)
    - `Send Sponsorship Request` (`/organization/sponsorships/new`)
    - Open the detail, printable invoice or receipt, and impact report from a row in My Sponsorships & Invoices (`/organization/sponsorships/[id]`).
  - **Opportunities** *(Disabled, non-clickable, **`Soon`** pill — matching `/talent`)*:
    - `Post an Opportunity` · `Soon`
    - `Applicants` · `Soon`
  - **Organization** *(Optional for Individual Sponsors; active for Organizations)*:
    - `Verification & Profile` (`/organization#profile`)
    - `Team Members` (`/organization#team`)
  - **Account**:
    - `Security` (`/account/security`)
- **Transport & Design Rules**: Standard client-side `fetch('/api/v1/...')` with `application/json` (never Next.js Server Actions), strict 5-color DBI palette, and browser Print-to-PDF for Invoice & Payment Receipt.

## Pages
- [ ] `frontend/app/auth/choose-account/page.tsx` & `forms.tsx` — Update account choice copy to **Learner** vs. **Partner (Individual Sponsor or Organization)**.
- [ ] `frontend/app/organization/page.tsx` — Grouped **Partner Workspace** shell allowing Sponsors without a company record to use Sponsorships immediately.
- [ ] `frontend/app/organization/sponsorships/page.tsx` — List of Partner's sponsorships (`GET /api/v1/sponsorships/me`) with status pills, NGN amounts, and invoice/receipt links.
- [ ] `frontend/app/organization/sponsorships/new/page.tsx` — Send Sponsorship Request form (`POST /api/v1/sponsorships`).
- [ ] `frontend/app/organization/sponsorships/[id]/page.tsx` — Printable Invoice / Confirmed Payment Receipt + Sponsorship Impact Report (`GET /api/v1/sponsorships/:id/invoice`, `GET /api/v1/sponsorships/:id/impact-report`) + visibility toggle.

## Implement in Phases
- **Phase 1**: Update `/auth/choose-account` copy + grouped Partner Sidebar on `/organization` without blocking unverified/no-org sponsors.
- **Phase 2**: Build `/organization/sponsorships`, `/organization/sponsorships/new`, and `/organization/sponsorships/[id]` with Invoice/Receipt print view & Impact Report.
- **Phase 3**: Verify `typecheck`, frontend unit tests, responsive layout, and Playwright E2E flow.

## Navigation and access requirements

Use **Partner Workspace** as the heading and **Partner (Individual Sponsor or Organization)** on the account-choice screen. Describe the choice as “Fund training programmes as an individual or organization.”

| Section | Items | Access and behavior |
| --- | --- | --- |
| Overview | Dashboard | Every signed-in Partner can open `/organization`. Show sponsorship shortcuts and an **Add Organization Details** action when the Partner has no organization. |
| Sponsorships | My Sponsorships & Invoices, Send Sponsorship Request | Available to Individual Sponsors and authorized organization members before verification. Make the funding party explicit when a Partner can pledge personally or for an organization. Validate authority to pledge for the chosen organization on the server. |
| Opportunities | Post an Opportunity, Applicants | Show **Soon** for every Partner in this release, including verified organizations. Render both items as static text with no URL, click handler or keyboard stop. |
| Organization | Verification & Profile, Team Members | Show these links for the selected organization when the member may view the corresponding section. Preserve the selected organization through `#profile` and `#team`. Apply existing role rules to edits, verification submissions and team actions. Follow the existing verification workflow and its availability. |
| Account | Security | Link to `/account/security` for all signed-in Partners. |

- Remove the empty-organization redirect from `/organization` and trace signup, email verification, sign-in and return URLs for the same assumption. Preserve invitation acceptance and optional organization setup.
- Individual sponsorship access follows the linked sponsor account. Organization sponsorship access follows authorized current membership in the sponsoring organization. Billing access is available to current organization owners and admins. Swagger documents this rule. Apply consistent access checks to lists, direct details, invoices, receipts, impact reports and visibility changes. Record the acting user separately from the funding party, including for DBI-admin-created pledges.
- Match the visibility toggle label to the existing API behavior. It controls whether sponsored candidates see the sponsor name on their profiles. Public showcase publication remains an admin action.
- PLAN-0017 owns the soft-launch opportunity listing, applications and authorized creator workflow. **Soon** defers the Partner sidebar entry points. Enable those links in a later release once destinations exist and server-side checks cover verification, role, ownership and applicant disclosure.

## Acceptance checks

- Verify a new Individual Sponsor reaches the workspace after email verification and subsequent sign-ins, can submit a personal pledge and open Security, and sees optional organization setup.
- Verify an unverified organization can use sponsorships before CAC verification. Confirm organization switching preserves the selected profile and team, and exercise profile and team permissions for owner, admin and lower-privilege roles.
- Verify both **Soon** items remain static text for verified and unverified Partners. Check existing PLAN-0017 entry points independently.
- Verify personal and organization pledges display under the correct funding party. Attempt direct access to another sponsor’s invoice, receipt and report, including after membership is revoked.
- Verify a pledge shows an invoice, payment confirmation produces a stable receipt across retries, impact metrics suppress small cells, and the sponsor-name toggle preserves public showcase publication.

# Implementation progress — 2026-12-10

Draft reviewed against the Partner Workspace discussion, PLAN-0017 and the workspace route at dev baseline 9089d7b. Implementation and acceptance checks remain pending.

## Backend and Platform Admin delivery

- Migration 0014_third_amphibian adds unique billing numbers and fills numbers for existing positive-value pledges. Existing receipts require a paid state, a recorded confirmation time and a payment reference. Existing sponsor ownership stays intact.
- Billing numbers use the UTC issue year and the full sponsorship UUID without hyphens. Invoice instructions come from DBI_SPONSORSHIP_PAYMENT_INSTRUCTIONS when configured. Otherwise the invoice directs the sponsor to contact DBI.
- Platform Admin shows invoice and receipt numbers on the sponsorship detail page. The existing payment confirmation action issues the receipt in the same transaction as activation and the audit entry.
- Admin operators can retrieve the same billing document through GET /api/v1/admin/sponsorships/:id/invoice. The Partner endpoint uses the separate Partner authorization scope.
- Fresh and populated migration checks passed against disposable local PostgreSQL. Live migration and Partner frontend delivery remain pending.

- Verification on the feature working tree passed for 44 backend tests, the workspace build and type check, both Platform Admin payment confirmation browser tests, and local Swagger and unauthenticated-route checks. Release verification and the live migration remain open.

# PLAN-0029: Controlled Certificate Workflow (Course Templates, Drafts, Super Admin Issuing)

# Status: COMPLETED
# Updated at: 2026-12-18
# Owner: Jed (full-stack)
# Depends on: PLAN-0028 (auto-generated DBI certificates)

## Scenario / Example
Ada, a DBI admin, opens **/platform-admin/certificates** for the *Digital Entrepreneurship & Financial Technology* course. The course has one **certificate template** (title, "held at Oboghoro, Delta State", "from 4 – 8 January 2027", signatory). She clicks **View sample certificate** and sees it with a placeholder name. She fixes a typo in the venue on the template, and the change shows on every certificate for that course. She clicks **Prepare certificates** for the 40 trainees. They sit as **Drafts**, then she submits them so they are **Pending**. Trainees see nothing yet.

Jed, a Super Admin, opens **Pending**, selects all (inbox style), ticks **Email trainees**, and sets the status to **Issued**. Only now do trainees see **View certificate** and the QR link verifies. Later he notices one surname is misspelled and edits that issued certificate directly.

## Summary
PLAN-0028 publishes certificates instantly. This plan:
1. Adds **one certificate template per course** in its own table. Every certificate for the course renders from it, so editing the template updates all of them (including issued ones).
2. Makes issuing controlled: `DRAFT → PENDING → ISSUED`, with `CANCELLED` as an exit. **Only Super Admin can set ISSUED.**
3. Lets Super Admin optionally email trainees when issuing, and edit issued certificates at any time.

## Data model
### New table `course_certificate_templates` (1 per course)
- `id`, `program_id` (unique FK → programs), `certificate_title` (defaults to course title), `heading` (default "Certificate of Attendance"), `body_line` (default "has attended and completed the course"), `location_label`, `date_range_label`, `issue_date`, `signatory_title` (default "President/CEO"), `updated_by_admin_id`, timestamps.
- Created automatically from course + cohort data the first time it's needed. Admins edit it after that.

### `credential_wallet_items` (certificate rows)
- Add `certificate_template_id` (FK), `certificate_status` enum (`DRAFT, PENDING, ISSUED, CANCELLED`), `recipient_name` (snapshot, editable), `issued_at`, `issued_by_admin_id`, `cancelled_reason`.
- Optional per-certificate overrides (`location_label`, `date_range_label` already exist from PLAN-0028): if empty, the template value is used. Normally left empty so template edits apply everywhere.
- Backfill: create templates for courses that already have certificates; link rows; visible ones become `ISSUED`, revoked ones become `CANCELLED`.
- One new migration. No edits to committed SQL.

## Lifecycle & permissions
| Action | DBI_ADMIN | SUPER_ADMIN | SPONSOR_REPORTER |
|---|---|---|---|
| View template / sample, all tabs | ✓ | ✓ | ✓ (read-only) |
| Edit course template | ✓ | ✓ | – |
| Create drafts, edit/delete drafts, submit → Pending, send back to draft | ✓ | ✓ | – |
| **Set Issued** (with optional "Email trainees") | – | ✓ | – |
| **Edit issued certificate** | – | ✓ | – |
| Cancel (reason required) | Draft/Pending only | Any | – |

- Trainees and the public passport only see `ISSUED`. `/league/[handle]` shows "cancelled" for cancelled IDs.
- Certificate ID is assigned at draft time and only becomes verifiable once issued.
- All transitions and template edits are audited.
- Issuing again is idempotent: already-issued rows are skipped and emails aren't re-sent.

## Backend API
- `GET /api/v1/admin/certificate-templates?programId=` and `PATCH /api/v1/admin/certificate-templates/:id`
- `GET /api/v1/admin/certificate-templates/:id/sample` returns render data with the placeholder name "Recipient Name"
- `GET /api/v1/admin/certificates?status=&programId=&q=&offset=&limit=` with per-tab `counts`
- `POST /api/v1/admin/certificates/drafts` `{ programId, cohortId? | userIds[] }` (replaces instant `issue`)
- `PATCH /api/v1/admin/certificates/:id` (DBI_ADMIN: Draft/Pending; SUPER_ADMIN: any incl. Issued)
- `POST /api/v1/admin/certificates/status` `{ ids[], status: PENDING|DRAFT|ISSUED|CANCELLED, reason?, emailTalents? }`. ISSUED is SUPER_ADMIN only (403 otherwise). CANCELLED requires a reason.
- `DELETE /api/v1/admin/certificates/:id` (Draft only)
- Brevo email "Your DBI certificate is ready" with a link to /talent/credentials, sent only when `emailTalents=true` and the row actually moved to ISSUED.
- Talent credentials and public passport filter to `ISSUED` and render from template + overrides.

## Frontend: /platform-admin/certificates
- **Course picker** at top, with a **Template card** for the selected course: summary fields, **View sample certificate** (modal with SAMPLE watermark) and **Edit template** (form with live preview; notes "applies to N certificates").
- **Prepare certificates**: pick enrolled trainees (search + select-all) and create drafts.
- **Tabs with counts:** All · Issued · Drafts · Pending · Cancelled.
- Table: checkbox + select-all, name, course, certificate ID, status chip, updated.
- Bulk bar depends on the tab:
  - Drafts: Submit for approval · Delete
  - Pending: (Super Admin) **Set as Issued** + ☐ Email trainees · Send back to draft · Cancel
  - Issued: (Super Admin) Cancel
- Row click opens a side drawer with the rendered certificate, editable recipient name/overrides (by permission) and history.
- Confirm dialog for issuing ("Issue 40 certificates and email 40 trainees?") and for cancel (reason). Skeleton loading. Short labels.

## Phases
1. Migration: templates table, status columns, backfill; talent/public read only `ISSUED` and render from template. Tests: drafts/pending invisible, template edit reflects on issued.
2. Template, sample, drafts, status and edit endpoints, plus email on issue. Tests: DBI_ADMIN gets 403 on ISSUED and on editing issued; reporter read-only; idempotent issue; no duplicate emails.
3. Admin UI: template card, sample modal, tabs, bulk bar with email checkbox, drawer.
4. Verify: typecheck, tests, builds; merge to dev → production.

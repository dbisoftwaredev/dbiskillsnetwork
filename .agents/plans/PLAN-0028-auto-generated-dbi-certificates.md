# PLAN-0028: Auto-Generated DBI Certificates

# Status: COMPLETED
# Updated at: 2026-12-18

## Scenario
DBI staff issue Certificates of Attendance to trainees who completed a course. Trainees view/print them from /talent/credentials; anyone can verify via QR on the public passport.

## Summary
- Certificate shows course title (no cohort), location ("held at ..."), training dates, issue date, President/CEO line, Certificate ID (DBI-CERT-YYYY-XXXXXX), QR verification link, Print / Save PDF.
- Migration `0018_busy_black_knight.sql`: certificateNumber (unique), certificateTitle, locationLabel, dateRangeLabel on credential_wallet_items.
- API: GET /api/v1/admin/certificates, POST /api/v1/admin/certificates/issue, DELETE /api/v1/admin/certificates/:id (DBI_ADMIN/SUPER_ADMIN; SPONSOR_REPORTER read-only).
- Frontend: /platform-admin/certificates, DbiCertificateModal, "View certificate" on /talent/credentials.

# Implementation progress — 2026-12-18
- [x] Schema + migration
- [x] Backend endpoints + tests (backend/test/certificates.test.ts)
- [x] Admin page + talent modal
- [x] typecheck, tests, builds passed

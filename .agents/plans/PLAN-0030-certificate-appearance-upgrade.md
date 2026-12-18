# PLAN-0030: Upgraded DBI Certificate Appearance (A4 Landscape Canvas, Self-Hosted Fonts & Logos)

# Status: COMPLETED
# Updated at: 2026-12-18
# Owner: Jed (full-stack)
# Depends on: PLAN-0028, PLAN-0029

## Scenario / Example
When Ada previews a sample certificate on `/platform-admin/certificates`, or when Timi opens **View certificate** on `/talent/credentials` and clicks **Print / Save PDF**, the certificate renders as a crisp, publication-grade **A4 landscape** document (`1123 × 794 px` canvas) matching `certificate_blue.png` from `certificate_package_v2`:
- Deep navy & gold double frame with diagonal corner ribbons.
- Top organization logo bar (DBI shield, Digital STEM League, BiniRiva Life).
- Self-hosted **UnifrakturCook** blackletter headline (*Digital Bridge Institute*), **Playfair Display** bold italic heading (*Certificate of Attendance*), and **Open Sans** body & recipient name (auto-shrinking from `44px` down to `28px` so long names stay on one line).
- Centered QR verification code (`70 × 70 px`) encoding `https://dsn.dbi.edu.ng/league/[handle]` (with Certificate ID underneath), flanked by the signatory block and issue date.
- Bottom **"TECHNOLOGIES USED IN THIS TRAINING"** strip with the 6 technology logos (Microsoft, Cisco, CompTIA, Google, Apple, Dell).

## Summary
Replace the ad-hoc CSS certificate layout in `frontend/components/dbi-certificate.tsx` with the exact `1123 × 794 px` A4 landscape layout, self-hosted `.woff2` fonts, and logo assets from `certificate_package_v2`, wired to our existing PLAN-0029 `course_certificate_templates` and `credential_wallet_items` data. Keep browser-native **Print / Save PDF** (no Puppeteer or BullMQ/Redis).

## Assets & Self-Hosted Fonts (`frontend/public/certificates/`)
Copy from `C:\Users\jedhp\Downloads\certificate_package_v2\`:
- `frontend/public/certificates/fonts/`:
  - `unifrakturcook-latin-700-normal.woff2`
  - `playfair-display-latin-700-italic.woff2`
  - `open-sans-latin-400-normal.woff2`
  - `open-sans-latin-600-normal.woff2`
  - `open-sans-latin-700-normal.woff2`
- `frontend/public/certificates/logos/`:
  - `dbi_international_centre_ict_studies.png`
  - `digital_stem_league.png`
  - `binriva_life.png`
- `frontend/public/certificates/logos/tech/`:
  - `microsoft.png`, `cisco.png`, `comptia.png`, `google.png`, `apple.png`, `dell.png`

## Frontend Changes
1. **`frontend/components/dbi-certificate.tsx`**:
   - Declare `@font-face` rules pointing to `/certificates/fonts/*.woff2` (zero external font dependency; works offline and in print/PDF).
   - Render the exact `1123 × 794 px` canvas from `certificate_blue.html`:
     - Frame: `2px #0b3a8c` inset `14px`, `1px #c9a227` inset `22px`.
     - Top-left & bottom-right `170px` navy corner ribbons (`#071a40 → #0b3a8c`) with `35px #1f6fd6` diagonal stripe.
     - Top logo row (DBI, Digital STEM League, BiniRiva Life).
     - Headline (*Digital Bridge Institute*), subtitle, flanked heading (*Certificate of Attendance* / template heading), *"This is to certify that"*, uppercase recipient name (auto-scaled `44px → 28px` for long names), 3-gold-dot rule, body line, course title, venue & training dates.
     - Footer row: signatory block (optional `signatoryName` + `signatoryTitle`), centered `70 × 70 px` QR code + `certificateNumber`, issue date block (`D Month YYYY`).
     - Bottom **"TECHNOLOGIES USED IN THIS TRAINING"** strip with the 6 tech logos.
     - Optional translucent **SAMPLE** watermark when `sample={true}` (for draft/pending/template previews).
   - On screen: scale the `1123 × 794 px` canvas smoothly to fit the modal width (`transform: scale(...)` via `ResizeObserver` so nothing ever overflows or wraps unexpectedly).
   - On `@media print`: `@page { size: A4 landscape; margin: 0; }` and render the `1123 × 794 px` canvas at `100%` (`297mm × 210mm`) with `print-color-adjust: exact` so **Print / Save PDF** is pixel-identical to `certificate_blue.pdf`.
2. **`frontend/app/platform-admin/certificates-workspace.tsx`**:
   - Update `MiniCertificate` in the template editor to reflect the new navy/gold/blue visual style.

## Optional Backend Follow-up (if needed)
- Add optional `signatory_name` column to `course_certificate_templates` if DBI wants a printed name above *President/CEO* (otherwise `signatoryTitle` defaults to `President/CEO`).

## Phases
1. Copy fonts and logo assets from `certificate_package_v2` into `frontend/public/certificates/`.
2. Rebuild `DbiCertificateModal` (`frontend/components/dbi-certificate.tsx`) using the exact `1123 × 794 px` layout from `certificate_blue.html`, responsive modal scaling, auto-shrinking recipient name (`44px → 28px`), and exact A4 landscape `@media print`.
3. Update `MiniCertificate` preview in `certificates-workspace.tsx` / `platform-admin.css`.
4. Verify with `npm.cmd run typecheck -w frontend`, `npm.cmd test -w frontend`, `npm.cmd run build -w frontend`, then merge and push to `dev` and `production`.

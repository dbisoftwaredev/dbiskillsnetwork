# Plan id
PLAN-0020

# Title
Digital Hunt Africa rebrand

# Status
IN_PROGRESS

# Created at
2026-12-15

# Updated at
2026-12-15

# Owner
Proposed: Kate for frontend, Jed for backend and release.

# Related plan
PLAN-0012 sponsorship and course tracking, PLAN-0014 email delivery, PLAN-0019 partner workspace.

# Affected repos
dbiskillsnetwork frontend, backend, tests, and current documentation.

# Approval
status: APPROVED approved_by: "Repository user" approved_at: "2026-12-15"

---

# Scenario / Example
A learner visits the site, creates an account, and receives a verification email. The site, browser tab, and email all say Digital Hunt Africa. A partner opening an existing profile link can still reach the same profile.

# Summary
Use **Digital Hunt Africa** for prose, metadata, accessible labels, sender names, and API documentation. Use **DIGITAL HUNT AFRICA** where the approved wordmark or display treatment calls for uppercase. Preserve the existing UI design. The draft treats Digital Bridge Institute, DBI Skills Network, and DBI product and issuer labels as distinct names, pending confirmation of the brand relationship.

Inventory baseline: the current checkout and locally available origin/dev at e345da702ddd76d9b9c021ec7998eb7cc34bcc36. Repeat the inventory on the refreshed implementation branch before editing.

# For Backend API

- [ ] In phase 1, update the welcome response in backend/src/app.module.ts, OpenAPI title, description and tag text in backend/src/swagger.ts, and operation descriptions in programs, opportunities, and sponsorships controllers. Check the welcome response's service label for monitoring or client dependencies. Preserve /api/v1 routes, operation IDs, and response schemas.
- [ ] Rebrand subjects and text/HTML bodies in backend/src/auth/email.service.ts and backend/src/auth/admin-invitation-email.ts. Cover verification links, verification codes, password resets, organization invitations, and platform-admin invitations. Review partner invoice and receipt output, seeds, and fixtures for embedded branding before release.
- [ ] Update sender defaults in backend/src/config.ts, examples in backend/.env.example, and deployment values that override the defaults. Check SMTP_FROM_NAME, BREVO_FROM_NAME, and legacy EMAIL_FROM_NAME in both environments. Verify sender address and link host separately from the display name.
- [ ] Update backend/test/swagger.test.ts, auth-email.test.ts, smtp-email.test.ts, and relevant invitation assertions. Verify the welcome payload, /api/docs, /api/docs-json, and sample delivered messages, including their links.

# For Frontend

- [ ] In phase 1, update the homepage header, footer, and accessible home links in frontend/app/page.tsx and shared branding in frontend/components/ui.tsx. Update root metadata in frontend/app/layout.tsx. Review favicon, social previews, logos, image-baked text, and alternative text on the rendered site. The tracked public asset inventory includes a DBI logo, whose replacement depends on brand approval.
- [ ] Update route titles and visible copy under frontend/app/auth, account/security, onboarding, organization (including invitations and sponsorships/invoices), talent (home, courses, credentials, opportunities, profile, and roadmap), and platform-admin. Include the account-choice legend and the connectivity message in frontend/lib/rules.ts.
- [ ] Update public profile titles and fallback labels in frontend/app/league/[handle]/page.tsx and frontend/components/profile.tsx. Review related sharing copy in talent/journey-ui.tsx. Exercise existing profile, Passport, and QR links.
- [ ] Review legal page titles and navigation in frontend/app/legal. Confirm the platform name in notice and terms copy with the document owner and retain the identified legal entity unless the owner approves a change.

# Phase 2 — Compatibility and release

- [ ] Confirm whether the release includes new artwork, domains, sender addresses, or public route names. The proposed baseline is a display-name change. Keep existing /league/[handle] URLs, dsn.dbi.edu.ng and dsn-api.dbi.edu.ng hosts, repository/package identifiers, database schema, and persisted identifiers for this release. A separately approved URL change needs redirects, existing-link tests, and coordinated hosting, origin, and email-link updates.
- [ ] Review CI/deployment workflows, Railway and cPanel settings, provider-managed email templates, and design and support material for names outside the source tree. Update README, active product guidance, and current launch material. Preserve dated logs and historical records as written.
- [ ] Search for the old name and case, hyphen, and compact variants across tracked source and affected assets. Review every remaining active match. Run npm.cmd test, npm.cmd run typecheck, npm.cmd run build, and npm.cmd run test:browser. Smoke-test homepage, account flows, admin and partner workspaces, public profiles, legal pages, and email at mobile and desktop sizes where applicable.
- [ ] Deploy frontend and backend together through dev, then production. Verify rendered branding, OpenAPI metadata, live sender display names, and existing deep links. Record evidence before checking off tasks. No migration is expected for the display-name scope.

# Brand configuration

- [ ] Prefer one shared, version-controlled brand module if it packages cleanly. Two or three small config files are also acceptable. If a shared module adds deployment complexity, use one local config per workspace: frontend, backend, and standalone platform admin. Application code should import the values from its config.
- [ ] Define explicit names for the supported forms. Use BRAND_NAME = "Digital Hunt Africa" for prose, page titles, accessible labels, API documentation, and email copy. Use BRAND_NAME_UPPERCASE = "DIGITAL HUNT AFRICA" for the wordmark and other approved uppercase display treatments. Derive the uppercase value from BRAND_NAME when casing is the only difference. Add other variables only when a real surface needs a distinct form.
- [ ] Keep deployment-specific sender overrides in the backend environment. Keep official artwork and legal wording under their respective owners. If the values are defined in multiple workspace configs, add a consistency check that fails when they disagree.
- [ ] Verify both workspace builds and packaged deployments, including Next.js standalone outputs and NestJS packaging. The implementation baseline serves platform admin from frontend/app/platform-admin. Audit the standalone admin app when integrating with a branch that includes it. Confirm a test name change propagates through browser metadata, admin branding, Swagger, and generated email after the normal rebuild and deployment.

# Implementation progress — 2026-12-15

- Implemented on codex/digital-hunt-africa from origin/dev e345da702ddd76d9b9c021ec7998eb7cc34bcc36 using two config files. The frontend owns the uppercase and initials variants because those are display treatments. The admin UI is part of the frontend on this baseline.
- Passed npm.cmd test (52 backend and 40 frontend tests), npm.cmd run typecheck, and npm.cmd run build. The homepage branding check passed on desktop and mobile. The initial browser run passed 35 of 36 tests and timed out on the existing desktop journey-scroll assertion.
- Preserved the DBI icons and the stored onboarding-draft key. No migration was needed. Deployment, live sender overrides, and acceptance review are pending.
- A full browser retry timed out during local server startup. A focused desktop rerun with one worker passed both the journey-scroll assertion and the homepage brand check.

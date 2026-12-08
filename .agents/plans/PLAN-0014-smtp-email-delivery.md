# Plan id
PLAN-0014

# Title
SMTP-first transactional email with Brevo fallback

# Status
IN_PROGRESS

# Created at
2026-12-08

# Updated at
2026-12-08

# Owner
Backend

# Related plan
PLAN-0001 and PLAN-0013

# Affected repos
Digital Stem League backend and deployment configuration

# Approval
status: APPROVED approved_by: "Requester" approved_at: "2026-12-08"

---

# Scenario / Example
A new member signs up and sees HTTP 503, “Email delivery is not configured.” With SMTP enabled, they receive the account verification email through the configured mail server. If SMTP definitively fails before accepting the message, the backend can try Brevo when it is configured.

# Summary
Use the existing SMTP settings as the primary transport in NestJS. Keep Brevo as an optional fallback. Apply provider selection to verification, password reset, MFA, organization invitations, and platform-admin account links. Signup continues to send the verification email. A dedicated welcome email is outside this plan.

# For Backend API
- [ ] Read `SMTP_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `SMTP_FROM_EMAIL`, and `SMTP_FROM_NAME` from the backend environment. Validate enabled SMTP settings and document them in `backend/.env.example`. Use the settings directly from Node through an SMTP client. Verify implicit TLS or required STARTTLS against the target mail server and keep certificate validation enabled.
- [ ] Route outbound messages through SMTP first when enabled and correctly configured. Use Brevo when SMTP is disabled or unavailable due to configuration, or when SMTP definitively fails to accept the message and Brevo is configured. Use bounded timeouts. Suppress automatic fallback after an ambiguous message submission to reduce duplicate sends.
- [ ] Preserve the existing `POST /api/v1/auth/signup` contract and provider-independent message content. Keep HTTP 503 for unavailable delivery, with “Email delivery is not configured” when neither provider is configured. Update Swagger wording and add sanitized diagnostics for provider selection and failures. Exclude credentials, recipient addresses, message bodies, and tokens from diagnostics.
- [ ] Cover SMTP success, disabled and invalid settings, Brevo-only compatibility, definite SMTP failure with Brevo fallback, ambiguous submission, missing providers, and provider failure with automated tests. Exercise signup’s failure and retry behavior with mocked transports. Run backend tests, typecheck, and build.
- [ ] Confirm the deployed backend can reach the configured SMTP server and the sender is authorized. Smoke-test signup through the verification link and confirm MFA and password reset at controlled staging addresses. Verify the fallback and rollback configuration before production rollout.

# For Frontend
- [ ] Verify the existing signup screen handles the verification response and HTTP 503. The transport change requires no new pages.

# Implementation progress — 2026-12-08
The requester approved the plan. Provider implementation and verification are pending.

# Implementation progress — 2026-12-08
Implemented SMTP-first delivery with optional Brevo fallback on branch `codex/plan-0014-smtp-email` from `origin/dev` at `1b75714`. All 29 backend tests, backend typecheck, and backend build passed. The local SMTP configuration parsed successfully. Live SMTP delivery, staging acceptance, and a commit link are pending.

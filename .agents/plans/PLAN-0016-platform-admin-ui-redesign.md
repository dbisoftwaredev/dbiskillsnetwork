# Plan id
PLAN-0016

# Title
Platform Admin UI Redesign (TailAdmin-Grade Console Inside `@dbi/frontend`)

# Status
DRAFT

# Created at
2026-12-08

# Updated at
2026-12-08

# Owner
Jed (Frontend — `frontend/app/platform-admin/`)

# Related plan
`PLAN-0013`, `PLAN-0015`

# Affected repos
`frontend/app/platform-admin/` (CSS + UI components only; zero backend changes, zero impact on Kate's `/frontend` pages)

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)
> **Scenario — Making the DBI Operations Console Look Like a Real Enterprise Portal:**
> Today, logging into `https://dsn.dbi.edu.ng/platform-admin` displays a bare unstyled wireframe: two rows of raw underlined links in a header bar, stark bordered metric boxes, and plain HTML bullet lists. That makes the portal look unfinished when demonstrating it to DBI executives, sponsors, and staff.
>
> With this redesign, logging into `/platform-admin` presents a crisp, TailAdmin-grade enterprise workspace in Digital Stem League's brand: a fixed Midnight Navy (`#10263B`) left sidebar with icons and pending queue badges, a clean white topbar showing the signed-in admin's avatar and role pill, clickable KPI cards with tabular metrics, structured data tables with status pills, elevated form cards, slide-over/split review panels, and a branded login + OTP screen—all strictly scoped under `.pa-shell` so Kate's user-facing pages are untouched.

---

# Summary
The earlier `PLAN-0013` worktree implemented all functionality cleanly, but skipped the TailAdmin visual design system and shipped a 41-line wireframe stylesheet (`globals.css` / `platform-admin.css`) using bare `<header>` nav links and `<ul>/<li>` bullet lists.

This plan upgrades **every page and component inside `frontend/app/platform-admin/`** to a cohesive, TailAdmin-inspired enterprise UI using:
- Strictly scoped `.pa-shell` CSS (`frontend/app/platform-admin/platform-admin.css`) — **zero** global resets or external Tailwind/CSS packages that could affect Kate's `/frontend` pages.
- Self-hosted typography already loaded in `frontend/app/layout.tsx` (`Inter_Tight` / `Outfit` / `Inter` / `Geist_Mono`).
- Crisp inline SVG icons (`icons.tsx`) and the 5-color DBI palette:
  - Midnight Navy `#10263B` (sidebar, headings, strong borders)
  - Ocean Teal `#128F8A` (primary CTAs, active nav highlights, KPI accents)
  - Electric Mint `#64DCD1` (verified/completed indicators, dark-bg focus/hover accents)
  - Cloud White `#F2F5FA` (workspace canvas)
  - Warm Gold `#D9AB60` (pending alerts, warning badges, refund review callouts)

---

# For Backend API
- **No backend changes required** — all endpoints (`PLAN-0013`, `PLAN-0015`, Brevo primary email) are already live and verified.

---

# For Frontend (`frontend/app/platform-admin/`)

## Features & Design System
- **TailAdmin Shell (`admin-page.tsx`, `platform-admin.css`, `icons.tsx`)**:
  - **Fixed `260px` Midnight Navy Sidebar** (collapses into an accessible slide-out drawer on mobile `< 960px`) with Digital Stem League logo lockup, grouped navigation (*Operations*: Overview, Org Verifications, RPL Credentials, Categories, Programs, Sponsorships, Opportunities; *Governance*: Admin Accounts, Password Resets, Audit Log), inline SVG icons, Ocean Teal active pills, and live pending count badges fetched from `/api/v1/admin/overview`.
  - **Sticky `64px` White Topbar** with mobile menu button, current page title/subtitle, signed-in admin initials avatar + name + role pill (`SUPER_ADMIN` / `DBI_ADMIN`), and clean Sign Out button.
- **Cards, Tables, Badges & Controls**:
  - White elevated cards (`#ffffff`, `border-radius: 12px`, `1px solid #e2e8f0`, subtle elevation shadow) on `#F2F5FA` canvas.
  - Responsive structured `<table>` data tables with uppercase muted headers, hover rows, tabular numerals, and right-aligned action buttons.
  - Semantic status pills (`PENDING` / `PLEDGED` in Warm Gold tint, `ACTIVE` / `VERIFIED` / `APPROVED` / `COMPLETED` in Ocean Teal / Electric Mint tint, `REJECTED` / `INACTIVE` in soft crimson tint).
  - Upgraded `<UserAutocomplete />` combobox with avatar initials, `@handle` badge, elevated result list, and crisp keyboard highlight.
  - Branded centered Auth card for `/platform-admin/login`, `/platform-admin/setup`, and `/platform-admin/reset-password`.
  - **CSS Skeleton Loading Blocks (No "Checking your session..." Flashes)**: Replace plain `"Checking your session..."` / `"Loading..."` text states with pure-CSS skeleton shimmer blocks (`.pa-skeleton`) inside the rendered sidebar/topbar shell—KPI card skeletons on Overview, table row skeletons on queues/lists, and detail card skeletons on sponsorship detail—respecting `@media (prefers-reduced-motion: reduce)`.

## Pages
- [ ] `platform-admin/login`, `setup`, `reset-password` — Branded Midnight Navy / Cloud White auth card with clean field spacing, styled 6-digit OTP challenge step, and accessible alert callouts.
- [ ] `platform-admin` (Overview) — 4-column responsive KPI grid with icons, trend/status labels, clickable jump-links into each queue, and Quick Actions bar.
- [ ] `platform-admin/verifications` & `rpl` — Structured pending review tables paired with a clean split/card decision panel (CAC details / signed evidence preview + Approve / Reject with mandatory reason).
- [ ] `platform-admin/categories`, `programs`, `opportunities` — Clean 2-column desktop layout (structured data table + elevated create/edit form card) with sector/category filter pills, multi-category chips, and State/LGA pickers.
- [ ] `platform-admin/sponsorships` & `[id]` — Clean sponsorships table (status pills, formatted NGN amount, Showcase badge); detail page with Impact Report KPI strip, Payment Confirmation card, Candidate Nomination card (`<UserAutocomplete />`), and Candidates table showing external-refund indicator badges cleanly.
- [ ] `platform-admin/admins`, `users`, `audit` — Structured governance tables with role/active status pills and resolved actor names/emails.

## Implement in Phases
- **Phase 1 (Shell, CSS Design System, Skeletons & Auth Screens)**: Rewrite `platform-admin.css` with TailAdmin-grade layout/cards/tables/pills/forms and `.pa-skeleton` shimmer blocks scoped under `.pa-shell`, add inline SVG `icons.tsx`, build Sidebar + Topbar shell in `admin-page.tsx` rendering skeleton blocks during initial session verification/page load instead of plain `"Checking your session..."` text, and restyle `/login`, `/setup`, `/reset-password`.
- **Phase 2 (Overview & All Operations/Governance Views)**: Upgrade Overview KPI cards and convert all queues/lists in `operations.tsx`, `admin-page.tsx`, and `user-autocomplete.tsx` from bare `<ul>/<li>` lists into polished tables, split review cards, and form cards.
- **Phase 3 (Responsive, Accessibility & Build Verification)**: Verify desktop (`1440px`) + mobile (`390px`) drawer behavior, WCAG AA contrast and focus-visible rings, run `npm.cmd run typecheck`, `npm.cmd test`, and `npm.cmd run build -w frontend`, and push to `dev` and `production`.

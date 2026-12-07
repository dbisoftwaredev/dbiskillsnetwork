# Plan id
PLAN-0010

# Title
cPanel Subdomain Hosting (`dsn.dbi.edu.ng` & `dsn-api.dbi.edu.ng`) & GitHub Actions FTP CI/CD Pipeline

# Status
IN_PROGRESS

# Created at
2026-12-07

# Updated at
2026-12-07

# Owner
JED

# Related plan
PLAN-0001, PLAN-0002, PLAN-0003 (Deployment & CI/CD infrastructure for Pilot and Production on shared cPanel alongside DBI-GCP-Backend)

# Affected repos
c:\laragon\www\dbiskillsnetwork
- Backend: `/backend` (built `dist/main.js`, self-contained production bundle, Drizzle `db:migrate` step)
- Frontend: `/frontend` (Next.js built `.next/` / standalone `server.js`, `API_ORIGIN` runtime proxy to `dsn-api.dbi.edu.ng`)
- CI/CD: `/.github/workflows/` (`dev.yml` staging deploy & `production.yml` production deploy via `SamKirkland/FTP-Deploy-Action@4.3.2`)

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)

> *DBI already hosts its EJS-based Global Certification Program (`DBI-GCP-Backend`) on `gcp.dbi.edu.ng` using cPanel's Node.js App (Phusion Passenger) and GitHub Actions FTP deployments (`tmp/restart.txt` + `SamKirkland/FTP-Deploy-Action@4.3.2`). Because Railway funds are not yet available, DBI needs to host **DBI Skills Network (DSN)** on the same cPanel server using `dsn.dbi.edu.ng` without clashing with GCP's files, Node version, ports, FTP accounts, or MySQL database.*

**How This Plan Fixes It:**
1. Hosts DSN directly inside **`dbi.edu.ng` cPanel** (which already has *Setup Node.js App* and owns `dbi.edu.ng`, avoiding WHM cross-user domain locks) using two isolated subdomain directories: `/home/<dbi-user>/dsn.dbi.edu.ng` (Frontend) and `/home/<dbi-user>/dsn-api.dbi.edu.ng` (Backend)—completely separate from `dbi.edu.ng`'s `public_html` and completely separate from `gcp.dbi.edu.ng`.
2. Uses **Neon PostgreSQL** + **Neon Object Storage** externally so DSN never touches cPanel MySQL/MariaDB or local disk uploads.
3. Compiles TypeScript (`backend/dist` and `frontend/.next`) inside **GitHub Actions** (`ubuntu-latest`) rather than on the shared cPanel server, then deploys self-contained artifacts via FTP (`SamKirkland/FTP-Deploy-Action@4.3.2`) to `ftp.dbi.edu.ng` with `tmp/restart.txt` Passenger restart triggers—mirroring `DBI-GCP-Backend`'s proven workflow.

---

# Summary

This plan prepares the `dbiskillsnetwork` monorepo for zero-conflict deployment on DBI's existing cPanel server under `dsn.dbi.edu.ng` (Frontend) and `dsn-api.dbi.edu.ng` (Backend):
1. **Direct Startup Targets (No Extra `app.js` Wrappers)**: Point cPanel's "Setup Node.js App" directly to the existing compiled `dist/main.js` for the backend and Next.js's native `server.js` (standalone output) or `next start` for the frontend, keeping local `npm run dev` and Render deployments untouched.
2. **Self-Contained Build Packaging**: Configure GitHub Actions (`ubuntu-latest`) to build `backend/dist` and `frontend/.next` and package clean, deployable folders with `tmp/restart.txt` for Passenger—eliminating workspace hoisting issues and avoiding `next build` on cPanel.
3. **GitHub Actions CI/CD Pipelines (Modeled on `DBI-GCP-Backend`)**:
   - `/.github/workflows/dev.yml`: On push to `dev`, runs `typecheck`, `test`, `build`, optionally runs `db:migrate` (for staging DB if configured), packages artifacts, touches `tmp/restart.txt`, and FTP-deploys to staging subdomains (`dev.dsn.dbi.edu.ng` / `dev-dsn-api.dbi.edu.ng` or configured staging targets).
   - `/.github/workflows/production.yml`: On push to `production` (or `main`), runs `typecheck`, `test`, `build`, touches `tmp/restart.txt`, and FTP-deploys to `dsn.dbi.edu.ng` (frontend) and `dsn-api.dbi.edu.ng` (backend) using dedicated scoped FTP secrets (`DSN_FTP_SERVER`, `DSN_FE_FTP_USER`, `DSN_FE_FTP_PASSWORD`, `DSN_BE_FTP_USER`, `DSN_BE_FTP_PASSWORD`).
4. **Database Migration Safety**: Run `npm run db:migrate -w backend` automatically in CI (against `DATABASE_URL` secret) or via a safe pre-deploy step so Drizzle migrations (`0000`–`0007+`) never lag behind deployed backend code.

---

# For Backend (`/backend` - NestJS on `dsn-api.dbi.edu.ng`)

- **Features**
  - **Existing `dist/main.js` Startup**: `backend` already compiles to `dist/main.js` and reads `process.env.PORT` / `HOST`, so cPanel's Node.js App can point directly to `dist/main.js` with no extra wrapper file.
  - **Self-Contained Production `package.json`**: Generate or ship a flattened `package.json` + `package-lock.json` (no monorepo workspace links) in the deployed bundle so `Run NPM Install` in cPanel (or pre-bundled `node_modules`) resolves `@nestjs/*`, `drizzle-orm`, `pg`, `argon2`, `files-sdk`, etc. cleanly.
  - **CI Migration Gate**: Run `npm run db:migrate -w backend` in GitHub Actions before restarting Passenger when `DATABASE_URL` secret is present.
- **Implement in Phases**
  - **Phase 1**: Verify `dist/main.js` `PORT` / `HOST` binding in `backend/src/config.ts` and `backend/src/main.ts` under Node 22.
  - **Phase 2**: Add CI packaging script to assemble `deploy/backend/` (`dist/`, `drizzle/`, `package.json`, `tmp/restart.txt`) and test booting `node dist/main.js` in isolation outside the monorepo.
  - **Phase 3**: Wire `SamKirkland/FTP-Deploy-Action@4.3.2` in `.github/workflows/dev.yml` and `.github/workflows/production.yml` and verify `/api/v1/health` and `/api/v1/health/ready` on `https://dsn-api.dbi.edu.ng`.

---

# For Frontend (`/frontend` - Next.js on `dsn.dbi.edu.ng`)

- **Features**
  - **Same-Origin `/api/*` Proxy Preservation**: Keep `frontend/next.config.mjs` rewriting `/api/:path*` to `${API_ORIGIN}/api/:path*`, setting `API_ORIGIN=https://dsn-api.dbi.edu.ng` in cPanel's Node.js App environment variables (zero frontend `.env` committed).
  - **Native Next.js Production Server**: Use Next.js's built-in `output: 'standalone'` (`server.js`) or `next start` listening on cPanel Passenger's `process.env.PORT` (no custom `app.js` wrapper).
- **Implement in Phases**
  - **Phase 1**: Verify `frontend` production build & standalone `server.js` / `next start` under Node 22 with `API_ORIGIN` pointing to a separate port/origin.
  - **Phase 2**: Add CI packaging step assembling `deploy/frontend/` (`.next/`, `public/`, `package.json`, `next.config.mjs`, `tmp/restart.txt`).
  - **Phase 3**: Wire FTP deploy to `dsn.dbi.edu.ng` and verify landing page, `/api/v1/health` proxy pass-through, auth, and Playwright smoke check.

---

# For CI/CD (`/.github/workflows/`)

- **Workflows to Create**
  - `[x]` `/.github/workflows/dev.yml` — Dev CI verification (`typecheck`, `test`, `build`) on push to `dev`.
  - `[x]` `/.github/workflows/production.yml` — Production CI + FTP deploy on push to `production` (runs `typecheck`, `test`, `build`, `db:migrate`, creates `tmp/restart.txt`, deploys backend to `dsn-api.dbi.edu.ng` (`dsn_api_admin@dsn-api.dbi.edu.ng`) and frontend to `dsn.dbi.edu.ng` (`dsn_admin@dsn.dbi.edu.ng`) via `SamKirkland/FTP-Deploy-Action@4.3.2` on `ftp.dbi.edu.ng`).

# Implementation progress — 2026-12-07 (`feat/plan-0010-cpanel-ftp-cicd`)
- Enabled conditional `output: 'standalone'` (`NEXT_OUTPUT_STANDALONE === 'true'`) in `frontend/next.config.mjs`.
- Added `"main": "dist/main.js"` and `files-sdk` + `@aws-sdk/*` runtime dependencies to `backend/package.json`.
- Created `.github/workflows/production.yml` and `.github/workflows/dev.yml`.
- Verified `npm.cmd run typecheck`, `npm.cmd test` (`24/24` backend + `9/9` frontend), and standalone `next build` producing `frontend/.next/standalone/frontend/server.js`.
- Serialized `deploy-frontend` after `deploy-backend` in `.github/workflows/production.yml` and documented `UV_THREADPOOL_SIZE=2` + Node `22.x`/`24.x` (`24.22.3`) settings for CloudLinux `NPROC` headroom.
- Switched `.github/workflows/production.yml` from FTP port `21` (blocked from Azure runners by server firewall) to cPanel UAPI/API 2 (`Fileman/upload_files` + `Fileman::fileop` extract over HTTPS port `2083`) using `CPANEL_API_TOKEN`.
- **Required GitHub Repository Secrets (Passwords / Credentials Only)**
  - `DSN_FE_FTP_PASSWORD` (password for `dsn_admin@dsn.dbi.edu.ng`, hardcoded in workflow)
  - `DSN_BE_FTP_PASSWORD` (password for `dsn_api_admin@dsn-api.dbi.edu.ng`, hardcoded in workflow)
  - `DATABASE_URL` (optional in CI if running `db:migrate` from GitHub Actions)

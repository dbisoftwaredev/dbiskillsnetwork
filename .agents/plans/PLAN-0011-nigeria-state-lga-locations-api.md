# Plan id
PLAN-0011

# Title
Nigeria State & LGA Locations Utility API + Onboarding State/LGA Capture

# Status
DRAFT

# Created at
2026-12-07

# Updated at
2026-12-07

# Owner
JED

# Related plan
PLAN-0001 (Goal-First Onboarding `/users/me`), PLAN-0002 (Talent Profile & Passport), PLAN-0006 (WorkforceIQ Regional State/LGA Intelligence)

# Affected repos
c:\laragon\www\dbiskillsnetwork
- Backend: `/backend` (`LocationsModule`, `UsersModule`, `PassportModule`, `schema.ts` migration `0008`)
- Frontend: `/frontend` (Kate's scope: Talent onboarding `/talent` State + dependent LGA dropdowns via `/api/v1/locations/states*` and `PATCH /api/v1/users/me`)

# Approval
status: DRAFT approved_by: "" approved_at: ""

---

# Scenario / Example (Real or Fictional)

> *During onboarding, talents currently enter a free-text `location` string (e.g., "Ibadan", "Oyo State", or "ibadan oyo"). That makes state-by-state and LGA-level job matching and WorkforceIQ regional analytics unreliable. By adding a standardized Nigeria 37-state / 774-LGA utility API (modeled on `tramga-backend-api`) and storing validated `state` and `lga` fields on `user_profiles`, both talent onboarding and downstream matching/analytics get clean, uniform Nigerian location data.*

---

# Summary

This plan adds:
1. **Nigeria State & LGA Reference Data (`backend/src/locations/data/nigeria-states-lgas.data.ts`)**: Full 37 Nigerian states (including FCT Abuja) and 774 LGAs with `listNigerianStates(search?)`, `findNigerianState(stateQuery)`, and `isValidNigerianLga(state, lga)` helpers (modeled on `C:\laragon\www\tramga\tramga-backend-api\src\kyc\data\nigeria-states-lgas.data.ts`).
2. **Public Locations Utility Endpoints (`LocationsModule`)**:
   - `GET /api/v1/locations/states` (optional `?search=`)
   - `GET /api/v1/locations/states/:state/lgas`
3. **Structured `state` & `lga` Persistence on `user_profiles`**:
   - Add nullable `state` (`varchar(80)`) and `lga` (`varchar(120)`) columns to `user_profiles` in `backend/src/schema.ts` + Drizzle migration `0008`.
   - Accept optional `state` and `lga` in `PATCH /api/v1/users/me` (`UpdateMeDto`), validating against `NIGERIA_STATES_LGAS` (including ensuring `lga` belongs to the selected `state`) and auto-populating `location` as `"<lga>, <state>"` when `location` is omitted for backward compatibility.
   - Return `state` and `lga` from `GET /api/v1/users/me`, `GET /api/v1/talent/profile/me`, `GET /api/v1/passport/me`, and `GET /api/v1/passport/public/:handle`.

---

# For Backend API (`/backend` - NestJS)

- **Features**
  - **Nigeria 37-State / 774-LGA Catalog**: Static, zero-DB-latency dataset + search/lookup/validation helpers.
  - **Backward-Compatible Profile Persistence**: Existing `location` field remains supported so current clients never break while new/updated onboarding UIs send structured `state` and `lga`.
- **Endpoints**
  - `[ ]` `GET /api/v1/locations/states` - Public: list all 37 Nigerian states (including FCT Abuja) and their 774 LGAs (`?search=` filter by name, code, alias, or LGA).
  - `[ ]` `GET /api/v1/locations/states/:state/lgas` - Public: list LGAs for a given state (by code e.g. `LA`/`FC`, name e.g. `Lagos`, or alias e.g. `Abuja`/`FCT`).
  - `[ ]` `PATCH /api/v1/users/me` - Extended to accept and validate optional `state` and `lga` (and return them on `GET /api/v1/users/me`, `GET /api/v1/talent/profile/me`, `GET /api/v1/passport/me`, and `GET /api/v1/passport/public/:handle`).
- **Implement in Phases**
  - **Phase 1**: Add `LocationsModule` (`nigeria-states-lgas.data.ts`, `locations.controller.ts`, `locations.module.ts`) and register in `AppModule`.
  - **Phase 2**: Add `state` and `lga` columns to `user_profiles` (`backend/src/schema.ts`), generate migration `0008`, and wire validation + persistence in `UsersModule` and `PassportModule`.
  - **Phase 3**: Add unit/policy tests (`locations.policy.test.ts` + `users-policy.test.ts`) and update `swagger.test.ts`.

---

# For Frontend (`/frontend` - Kate's Scope)

- **Features**
  - Replace or augment the free-text `location` input in Talent Onboarding (`/talent`) with a **State** `<select>` and dependent **LGA** `<select>` powered by `/api/v1/locations/states` and `/api/v1/locations/states/:state/lgas` via client-side `fetch()`.
  - Submit `state` and `lga` in the `PATCH /api/v1/users/me` JSON body (standard `fetch`, no Next.js Server Actions).
- **Pages**
  - `[ ]` `/talent` - State & LGA dropdowns during onboarding/profile update.
- **Implement in Phases**
  - **Phase 1**: Fetch `/api/v1/locations/states` on onboarding form load and populate State dropdown.
  - **Phase 2**: Populate LGA dropdown dynamically when State changes (via `/api/v1/locations/states/:state/lgas` or the `lgas` array already returned by `/api/v1/locations/states`), and send `{ state, lga }` on `PATCH /api/v1/users/me`.
  - **Phase 3**: Verify mobile responsiveness and Playwright test coverage.


---

# Implementation progress — 2026-12-07
- **Branch**: `feat/plan-0011-0012-locations-categories-sponsorships`
- **Backend implemented**:
  - Added `LocationsModule` (`backend/src/locations/`) with full 37-state / 774-LGA dataset and `validateNigerianStateAndLga()`, exposing `GET /api/v1/locations/states` and `GET /api/v1/locations/states/:state/lgas`.
  - Added `state`, `lga`, and `ageBand` to `user_profiles` in `backend/src/schema.ts` and generated Drizzle migration `backend/drizzle/0008_nice_sebastian_shaw.sql`.
  - Updated `UsersModule` (`GET/PATCH /api/v1/users/me`) and `PassportModule` (`GET /api/v1/talent/profile/me`, `GET /api/v1/passport/public/:handle`) to validate and expose `state` and `lga`.
- **Verification**: `npm.cmd run typecheck -w backend`, `npm.cmd run build -w backend`, and `npm.cmd test -w backend` (27/27 passing, including `test/locations-categories-sponsorship.test.ts` and `test/swagger.test.ts`).
- **Remaining before `[x]`**: Run live PostgreSQL migration (`0008_nice_sebastian_shaw.sql`), end-to-end DB integration checks, and frontend onboarding/explorer UI wiring (Kate).

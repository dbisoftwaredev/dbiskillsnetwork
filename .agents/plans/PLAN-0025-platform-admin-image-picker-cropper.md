# Plan id
PLAN-0025

# Title
Platform Admin Reusable Image Picker, Cropper & Optimizer (CrimFig Pattern)

# Status
COMPLETED

# Created at
2026-12-18

# Updated at
2026-12-18

# Owner
Jed (Full-Stack — `backend/src/storage/` & `frontend/app/platform-admin/`)

# Related plan
`PLAN-0024`

# Affected repos
`backend/` (`storage/`), `frontend/app/platform-admin/`

# Approval
status: APPROVED approved_by: "Jed" approved_at: "2026-12-18"

---

# Summary
Implemented a reusable drag-and-drop **Image Picker + Direct Crop Dialog (`react-image-crop`) + Browser-Side Optimizer** in `frontend/app/platform-admin/`, backed by validated Neon Object Storage admin media presign and public redirect routes. Wired into Courses (`/platform-admin/courses`) for Add and Edit course cover photos.

---

# Implementation Checklist
- [x] `react-image-crop` installed in `@dbi/frontend`.
- [x] `PresignAdminMediaDto`, `StorageService.presignAdminMedia`, `StorageService.getPublicMediaUrl`, `AdminStorageController` (`POST /api/v1/admin/storage/presign-media`), and public media redirect (`GET /api/v1/storage/public/:folder/:filename`) in `backend/src/storage/`.
- [x] Pure optimization math (`image-math.mjs`) and canvas crop/encode engine (`image-preparation.ts`) with WebP `0.97` quality, `Compact (<= 100 KB)` / `Standard (<= 250 KB)` / `Larger (<= 300 KB)` budgets, and smooth `0.95x` dimension stepping.
- [x] Reusable `ImagePickerWithCrop` (`image-picker.tsx` + modal/dropzone styles in `platform-admin.css`) with presets (`Landscape 16:9`, `Card 4:3`, `Square 1:1`, `Original`, `Custom W:H`), `Rotate 90°`, `Reset`, live dimensions/KB summary, and URL fallback.
- [x] Wired into Courses (`/platform-admin/courses`) Add and Edit forms in `operations.tsx`.
- [x] Unit tests (`backend/test/admin-media-storage.test.ts` + `frontend/test/image-preparation.test.mjs`) and full `typecheck`, `test`, and workspace builds passing.

# Bill-X (Billix)

Offline-first Indian retail POS & multi-terminal billing monorepo built with **Next.js App Router**, **Express + TypeScript**, **Dexie.js (IndexedDB)**, **Prisma**, and **Neon**.

## Architecture

```mermaid
flowchart LR
  Web["Web POS (Next.js + Dexie IndexedDB)"] -->|"REST + Bearer JWT + Idempotency Keys"| API["Express API (@billix/backend)"]
  Mobile["Phase 2 Mobile POS (Expo/Flutter)"] -.->|"Shares @billix/shared"| API
  API -->|"Prisma (public schema, FOR UPDATE)"| PG["Neon PostgreSQL 18"]
  API -->|"JWKS + Better Auth"| Auth["Neon Better Auth (neon_auth)"]
  API -->|"Presigned S3 URLs"| S3["Neon Object Storage"]
  API -->|"Capability Tokens"| RT["Neon Realtime"]
```

## Monorepo Structure

- `packages/shared/` (`@billix/shared`) — Domain types, Zod validation schemas with Indian phone/GSTIN/UPI normalization, integer-paise money math, GST engine (inclusive/exclusive, CGST/SGST vs IGST, HSN/SAC), CSV formula neutralization (`sanitizeCsvCell`), bilingual `en`/`ta` receipt formatter (`formatBilingualReceipt`), and ESC/POS binary receipt builder (`buildEscPosReceiptBytes`).
- `backend/` (`@billix/backend`) — Node.js + Express + TypeScript API server with Prisma (`public` schema only), Happy Eyeballs DNS family selection + graceful shutdown, response compression, weak ETags, `X-Request-Id` tracing, `Server-Timing` profiling, Argon2 Manager PINs with 5-attempt lockout, `SecurityAuditLog`, LAN/Wi-Fi RAW TCP 9100 print relay, and hardened S3 presigned storage.
- `web/` (`@billix/web`) — Installable PWA Next.js 15 App Router POS with Dexie.js v4 compound-indexed offline catalog/queue, BroadcastChannel multi-tab coordination, WebUSB / Web Bluetooth / LAN / Wi-Fi / System Print engine, custom editable English (`en`) & Tamil (`ta`) `58mm`/`80mm` receipt templates, and lazy-loaded Recharts + A4 PDF analytics export.
- `mobile/` — Phase 2 placeholder for mobile POS clients sharing `@billix/shared` and `./designref/mobile*.png` designs.

## Multi-Transport Printers & Bilingual (`en`/`ta`) Templates

Configure hardware devices and receipt layouts under **Settings → Printers & Devices** and **Settings → Bill Template & Languages**, then switch active counter printer & template live on `/billing`:

- **USB** — WebUSB bulk-out ESC/POS dispatch with local device pairing memory.
- **Wired LAN (Ethernet)** & **Wi-Fi IP** — Real-time backend RAW TCP port `9100` socket relay with SSRF loopback/metadata protection.
- **Bluetooth** — Web Bluetooth BLE GATT chunked transfer for portable `58mm`/`80mm` thermal printers.
- **System Print Fallback** — Calibrated `58mm` / `80mm` print sheets (`@media print` + `Noto Sans Tamil`) whenever headless/browser printing is needed.
- **Custom Named Bilingual Templates** — Strictly **English (`en`)** and **Tamil (`ta`)** with editable store header, tagline, footer, Logo/GSTIN/HSN/CGST-SGST/UPI QR toggles, and real-time thermal preview.

## Security Controls

- **Multi-Tenant RBAC (`OWNER | MANAGER | CASHIER`)** — Strict `req.auth.userProfile.storeId` isolation across all routes (`403 FORBIDDEN_STORE_ACCESS` on foreign store IDs), plus per-user Manager PIN 5-failure lockout (`423 MANAGER_PIN_LOCKED`).
- **Transport & Payload Hardening** — Helmet CSP/HSTS/Permissions-Policy, CORS strict allowlist, `415 UNSUPPORTED_MEDIA_TYPE` JSON enforcement, HPP query guard, rate limiting (`2000 / 15m` API, `20 / 15m` sensitive actions), and SVG XSS blocking + MIME/extension parity on S3 presigned uploads (`60s` PUT / `300s` GET).
- **Immutable Audit Trail & CSV Safety** — `SecurityAuditLog` records auth/recovery, PIN verification/lockouts, invoice voids/returns, stock adjustments, printer/template changes, staff edits, and backup restore; CSV exports neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`).

## Neon 4-Service Matrix

| Service | Usage in Bill-X | Verification |
|---|---|---|
| **Neon PostgreSQL 18** | `public` schema (`Store`, `Product`, `StockLedger`, `Invoice`, `CreditNote`, `Shift`, `Customer`, `KhataEntry`, `PrinterDevice`, `ReceiptTemplate`, `SecurityAuditLog`) | `prisma db push` + `verify-neon.mjs` |
| **Neon Better Auth** | Email/password, Google OAuth, password reset, JWT/JWKS verification | `GET /api/auth/me` + JWKS probe |
| **Neon Object Storage** | Presigned upload/download for raster store logos (`PNG`/`JPG`/`WEBP` ≤ 5 MB) & JSON backups | Put → Presigned GET → Delete probe |
| **Neon Realtime** | Sealed capability streams (`invoices`, `stock`) with automatic delta-sync fallback | `POST /api/realtime/seal` |

## Local Setup

```bash
# 1. Install dependencies across workspaces
npm install

# 2. Configure environment files (never commit .env or .env.local)
cp backend/.env.example backend/.env
cp web/.env.example web/.env.local

# 3. Generate Prisma client, push schema, and seed demo data
npm run db:generate
npm run db:push
npm run db:seed

# 4. Run development servers
npm run dev:backend   # http://localhost:5000
npm run dev:web       # http://localhost:3000
```

## Verification Commands

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:integration --workspace=@billix/backend
node backend/scripts/verify-neon.mjs
node web/scripts/verify-e2e.mjs
```

## POS Billing Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `?` | Open Keyboard Shortcuts Help overlay |
| `Ctrl + K` | Open Quick Command Palette (jump screens or catalog) |
| `F2` | Focus barcode / product search input |
| `F4` | Hold / Park current cart |
| `F8` | Finalize **Cash** bill & print thermal receipt |
| `F9` | Finalize **QR (Online)** bill & open dynamic UPI QR modal |
| `F10` | Reprint last finalized bill |
| `Esc` | Close active modal / drawer |

## Phase 2 Mobile Handoff

- Reuse `@billix/shared` integer-paise math, GST calculations, Zod schemas, `formatBilingualReceipt` (`en`/`ta`), and `buildEscPosReceiptBytes` directly inside `mobile/` (`React Native` / `Flutter` bridge).
- Sync store settings, `PrinterDevice` hardware profiles (`USB | WIRED_LAN | BLUETOOTH | WIFI`), and custom `ReceiptTemplate` records via `/api/sync/pull` and `/api/printers` / `/api/receipt-templates`.
- Register `M1`, `M2`, ... terminals via `POST /api/store/terminals` (`type: "MOBILE"`), sharing the exact same Neon Postgres ledger and UI designs in `./designref/mobile*.png`.

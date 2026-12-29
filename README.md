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

- `packages/shared/` (`@billix/shared`) — Domain types, Zod validation schemas with Indian phone/GSTIN/UPI normalization, integer-paise money math, GST engine (inclusive/exclusive, CGST/SGST vs IGST, HSN/SAC), terminal invoice formatter, and UPI URI builder.
- `backend/` (`@billix/backend`) — Node.js + Express + TypeScript API server with Prisma (`public` schema only), response compression, TTL query cache, `X-Request-Id` tracing, `Server-Timing` profiling, Argon2 Manager PINs, and S3 presigned storage.
- `web/` (`@billix/web`) — Installable PWA Next.js 15 App Router POS with Dexie.js offline catalog/queue, exponential-backoff sync, 58mm/80mm thermal receipts, Tamil/Hindi/English independent UI & bill languages, and A4 PDF analytics export.
- `mobile/` — Phase 2 placeholder for mobile POS clients sharing `@billix/shared`.

## Neon 4-Service Matrix

| Service | Usage in Bill-X | Verification |
|---|---|---|
| **Neon PostgreSQL 18** | `public` schema (`Store`, `Product`, `StockLedger`, `Invoice`, `CreditNote`, `Shift`, `Customer`, `KhataEntry`) | `prisma db push` + `verify-neon.mjs` |
| **Neon Better Auth** | Email/password, Google OAuth, password reset, JWT/JWKS verification | `GET /api/auth/me` + JWKS probe |
| **Neon Object Storage** | Presigned upload/download for store logos, product assets, JSON backups | Put → Presigned GET → Delete probe |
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
| `Ctrl + K` | Open Quick Command Palette (jump screens or catalog) |
| `F2` | Focus barcode / product search input |
| `F4` | Hold / Park current cart |
| `F8` | Finalize **Cash** bill & print thermal receipt |
| `F9` | Finalize **QR (Online)** bill & open dynamic UPI QR modal |

## Phase 2 Mobile Roadmap

- Reuse `@billix/shared` money math, GST calculations, and Zod schemas inside `mobile/`.
- Register `M1`, `M2`, ... terminals via `POST /api/store/terminals` (`type: "MOBILE"`).
- Share the same Neon Postgres ledger and idempotent `/api/sync/push` + `/api/sync/pull` endpoints.

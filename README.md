# Bill-X / Billix

Offline-first retail POS & multi-billing monorepo built for Indian retail stores.

## Monorepo Structure

- `packages/shared/` (`@billix/shared`) — Domain types, Zod schemas, strict integer-paise money math, GST tax engine (inclusive/exclusive, CGST/SGST vs IGST, HSN/SAC), terminal-prefixed invoice formatter, and UPI URI builder.
- `backend/` (`@billix/backend`) — Node.js + Express + TypeScript API server with Neon PostgreSQL (`Prisma`), Neon Better Auth (`UserProfile` linked to `neon_auth.user.id`), Neon Object Storage, and security middleware.
- `web/` (`@billix/web`) — Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + Dexie (IndexedDB offline-first POS).
- `mobile/` — Phase 2 placeholder for Expo/Flutter mobile POS sharing `packages/shared`.
- `designref/` — UI/UX design references for Web (Phase 1) and Mobile (Phase 2).

## Prerequisites

- Node.js >= 20
- npm >= 10
- Neon PostgreSQL project (with `DATABASE_URL` pooled & `DIRECT_URL` unpooled)

## Common Commands

```bash
# Install all workspace dependencies
npm install

# Build and typecheck all workspaces
npm run build
npm run typecheck

# Run tests
npm test

# Prisma client & database setup
npm run db:generate
npm run db:push
npm run db:seed

# Development servers
npm run dev:backend
npm run dev:web
```

# GrowerTrace — تعاونية تل الرمانة

Internal Arabic RTL crop lifecycle application: intake, human assessment, approved pricing, entitlements, payment recording and export-shipment provenance.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Apply additive SQL migrations as documented in `docs/account-operations.md`; do not use schema push for this existing dataset.
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- Frontend: `artifacts/growers-coop/src/pages/trace-*`, context in `src/lib/trace.tsx`.
- API: `artifacts/api-server/src/routes/growertrace.ts`; domain rules and CSV exports in `src/lib/trace-*`.
- API contracts: `lib/api-spec/openapi.yaml`. Persistence: `lib/db/src/schema/trace.ts` and `auth.ts`.

## Architecture decisions

- The existing six cooperative tables are the authoritative business data source, by the user's explicit request. The JSON ledger now holds only staff, approved price rules, audit, version and idempotency metadata. Commands atomically write relational rows and metadata.
- Historical rows are preserved and visible read-only. Missing crop, evaluation timestamp, approval, price, and per-delivery shipment weights must not be invented. Historical payments are displayed separately, not deducted from new obligations until explicitly reconciled. Old browser demo data remains untouched and is not imported.
- Application commands lock the ledger and business tables for consistent ID allocation and financial/quantity checks. This intentionally prioritizes correctness for a single cooperative over high-write-volume scalability.
- Prices are explicitly adopted by the administrator, with no invented tariff. Current supported formula is accepted kilograms × approved price, rounded to two decimals. Existing approvals retain their price snapshot.
- Approved records cannot currently be amended; evaluation revisions before approval retain history. Post-approval corrections need a controlled reversal workflow, not overwritten financial/source records.
- No visitor can claim administrator access. A trusted operator verifies and links migrated stable identities, or bootstraps only an administrator-free cooperative. See `docs/account-operations.md`.
- The first screen verifies the **existing** manager's original Replit identity once, then collects email/password in the app. Daily login is email/password; employee requests follow activation. Operator-issued private setup links remain a recovery option.

## Product

Persistent grower and delivery records, human evaluation history, delivery approval, versioned prices, per-currency balances, partial payment recording, multi-delivery shipments with allocated weights, CSV statements and buyer traceability exports, roles, and audit log. Recording a payment does not initiate a bank transfer. Buyer exports are not official certificates.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Database schema includes all six existing cooperative tables with their original fields and constraints. Only additive workflow metadata and shipment allocation columns were introduced. Never replace or truncate source tables.
- Explicit JSX generic arguments break preview instrumentation; prefer inferred JSX types.
- Auth uses private email/password accounts, expiring single-use activation links and revocable database sessions. Membership, tenant and granular permissions are server-owned. Production writes require an exact HTTPS `APP_ORIGIN`.
- Domain regression: bundle `src/lib/trace-domain.test.ts` with esbuild and run with `node --test`.
- Relational regression: `src/lib/trace-storage.test.ts` uses an explicit transaction and rollback, verifies source snapshots and the linked write lifecycle. Its original-data counts describe the initial fixture and must be updated if legitimate business records are added.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

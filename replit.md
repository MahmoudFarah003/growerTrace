# GrowerTrace — تعاونية تل الرمانة

Internal Arabic RTL crop lifecycle application: intake, human assessment, approved pricing, entitlements, payment recording and export-shipment provenance.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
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

- A transaction-locked PostgreSQL ledger was chosen for the initial single-cooperative version so balances, audit, deduplication, and quantity allocation commit atomically. This serializes writes; normalize/partition before high-volume multi-cooperative use.
- Existing database tables and old browser demo records were deliberately not imported: their approval, evaluation and price provenance is unverified. Never run unfiltered schema pushes that could drop them.
- Prices are explicitly adopted by the administrator, with no invented tariff. Current supported formula is accepted kilograms × approved price, rounded to two decimals. Existing approvals retain their price snapshot.
- Approved records cannot currently be amended; evaluation revisions before approval retain history. Post-approval corrections need a controlled reversal workflow, not overwritten financial/source records.
- First authenticated user initializes the cooperative as administrator; subsequent users await an admin-assigned role. Complete initial setup before sharing the published URL.

## Product

Persistent grower and delivery records, human evaluation history, delivery approval, versioned prices, per-currency balances, partial payment recording, multi-delivery shipments with allocated weights, CSV statements and buyer traceability exports, roles, and audit log. Recording a payment does not initiate a bank transfer. Buyer exports are not official certificates.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Database push is filtered to app-owned users, sessions and trace_ledgers tables to preserve legacy tables.
- Explicit JSX generic arguments break preview instrumentation; prefer inferred JSX types.
- Auth uses Replit OIDC and server-owned identity. Pending users cannot access operational records.
- Domain regression: bundle `src/lib/trace-domain.test.ts` with esbuild and run with `node --test`.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

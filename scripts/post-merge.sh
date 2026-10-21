#!/bin/bash
set -euo pipefail
pnpm install --frozen-lockfile
# Existing operational records must never pass through a destructive schema push.
# These reviewed migrations are additive, transactional and repeatable.
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f lib/db/migrations/0001_relational_trace_workflow.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f lib/db/migrations/0002_cooperative_accounts.sql

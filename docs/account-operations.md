# Private accounts: operator runbook

Apply the reviewed additive migration first; never use schema push. Take and verify a backup and preservation report. Configure `APP_ORIGIN` to the application's exact public HTTPS origin (no path). The API deliberately fails closed for writes in production without it. HTTPS is mandatory: session cookies are Secure, HttpOnly and SameSite=Strict.

## Migration and release order

This workspace has applied the migration only to its development database. Production is not changed by this task. Coordinate a maintenance window for the actual release: pause old application writes, take a restorable database backup, and run the SQL using the trusted operator environment against the intended database:

`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f lib/db/migrations/0002_cooperative_accounts.sql`

The prerequisite is the existing relational workflow migration (`0001_relational_trace_workflow.sql`). The new migration runs in one transaction with preflight checks, keeps the original constraints, adds same-tenant foreign keys, and verifies complete ordered source-row/user/ledger snapshots before committing. It aborts for unmapped staff or unexpected legacy business containers rather than discarding them. It is repeatable; do not substitute an automatically generated destructive schema diff.

Start the new application only after this succeeds and the exact HTTPS origin is configured. Link the verified existing administrator as described below, test activation/login, and then resume access. Old OIDC sessions are intentionally not accepted. If preflight or preservation verification fails, the transaction rolls back: stop and investigate the named mapping/data issue before retrying. If a release must be reverted after new writes, preserve the database and use a reviewed recovery plan; never roll back by dropping tenant columns or restoring a stale backup over newer business entries.

## Identity verification and initial setup

### Manager-first screen for the existing cooperative

The first anonymous screen now opens the manager-activation form when the existing cooperative has no active password-bearing administrator. This is **not** creation of a new cooperative or a replacement manager: it targets an existing, verified admin membership and keeps its stable user ID, source rows and historical audit intact.

The normal flow is now a single **ابدأ تفعيل حساب المدير** button. The manager verifies the original Replit identity once, then enters their chosen email/password on screen. The server checks the OIDC subject against the exact existing administrator ID, not the provider email. State, nonce and PKCE protect the verification; the browser carries only an opaque short-lived flow cookie. Callback success creates an HttpOnly setup cookie, never an ordinary application session. Email/password remains the daily login method. No project files or copied codes are required for the normal flow.

Production needs the existing `REPL_ID` runtime configuration and exact HTTPS `APP_ORIGIN`. Replit discovery is fixed to `https://replit.com/oidc`. A missing configuration, provider failure, cancelled flow or different Replit identity fails closed with a retry message; it never provisions a new user. The callback URI is the configured application origin plus `/api/auth/setup/replit/callback`.

**Operator recovery only:** if the original manager cannot use that identity, an operator with trusted workspace/database access verifies their stable ID out-of-band, then issues a private one-time setup link without collecting their email or password in chat:

`pnpm --filter @workspace/api-server exec tsx src/scripts/manager-setup.ts --verified-user-id VERIFIED_EXISTING_ADMIN_ID --cooperative-id 1 --operator-name OPERATOR --reason VERIFIED_REASON --output /secure/private/new-manager-setup-link.txt --confirm-verified --origin https://EXACT_APP_ORIGIN`

Use the actual application origin in the intended environment. A development link does not activate a production database. The output file must not already exist and is owner-only (0600). Keep it outside source control/public assets; `.local/private/` is ignored by both Git and publishing in this project. The token lasts **one hour**; reissuing invalidates outstanding manager-setup links for that cooperative. Never add issuance to a public endpoint or automatic startup/merge step. Share the link only with the verified manager and remove the file afterwards. After a task merge, issue a fresh link from the main workspace if the private file was not transferred; never commit a token to make it transfer.

At `/setup#token=...`, the manager enters their name, chosen email, password and confirmation on screen. The fragment is cleared from the address bar. A manual setup-code field is available when the link is not used. Successful activation creates credentials for the original identity, records the display-name change, consumes outstanding tokens and revokes prior sessions. It does not sign in automatically. The next step is `/login`, then employee management.

The setup endpoint never accepts a cooperative ID, role or target user ID from the browser. It rejects replayed/expired/wrong-purpose tokens, other tenants, inactive/non-admin targets, identities that already have credentials, conflicting emails and attempts after another admin has activated. The normal password-token endpoint cannot consume setup tokens. If credentials already exist, use the existing activation/reset or trusted recovery process instead.

Employee account requests are blocked on the server until manager activation is complete. `/login` stays available so recovery and existing accounts are not trapped behind setup.

There is no first-visitor administrator. The user-facing `/register` screen allows requests for pending employee accounts only; it never grants access, links historical identities, or provisions an administrator. Requests appear in the existing administrator employee list for out-of-band identity verification and role assignment. No automatic email is sent. An administrator must still be securely established using this operator process; registration is not a shortcut around it.

Access to the server/database operator environment is the trust boundary; keep it restricted. The CLI requires an operator name, reason, explicit confirmation of out-of-band identity verification and an owner-only output file. Never paste activation links into logs, tickets, source control or command arguments. Tokens expire in 24 hours; only hashes are stored in the database.

1. Inspect the migrated `users` and `cooperative_memberships` mapping in the trusted database environment.
2. Verify the employee's original stable user ID against authoritative staff records and verify their email out-of-band. Email equality alone is not verification. Do not delete/recreate migrated identities.
3. Link the exact verified ID. Existing membership role, permissions, display name, cooperative and all historic actor IDs remain unchanged:

   `pnpm --filter @workspace/api-server exec tsx src/scripts/accounts.ts --mode link --cooperative-id 1 --verified-user-id VERIFIED_ID --email VERIFIED_EMAIL --operator-name OPERATOR --reason VERIFIED_REASON --output /secure/private/account-link.txt --confirm-verified`

4. Only if the migrated cooperative has **no administrator membership at all**, provision a new administrator:

   `pnpm --filter @workspace/api-server exec tsx src/scripts/accounts.ts --mode bootstrap --cooperative-id 1 --name ADMIN_NAME --email VERIFIED_EMAIL --operator-name OPERATOR --reason VERIFIED_REASON --output /secure/private/bootstrap-link.txt --confirm-verified`

Bootstrap serializes on the cooperative row; simultaneous attempts cannot create multiple initial admins. If an existing administrator exists (even disabled), bootstrap refuses; use the verified linking/recovery process. CLI does not create cooperatives, choose staff roles or merge matching emails. Migration owns cooperative creation.

Share the file's link privately with the verified recipient, then securely remove the file. It uses a URL fragment to keep the token out of HTTP access logs. The CLI never prints the token. The employee chooses their own password, then signs in normally. Passwords require 12–128 characters and at most 72 UTF-8 bytes (bcrypt's input limit), bcrypt cost 12.

## Administration and recovery

Disabling or demoting an administrator requires another active administrator with a completed password setup. An invitation or reset-pending admin with no password does not count as a usable replacement. The cooperative row lock serializes this protection against concurrent changes.

Signed-in admins create employees and receive a single-display activation link. No automatic email delivery is configured. Issuing a new link invalidates older links. Reset immediately removes the old password and revokes all sessions; completion is single-use and revokes sessions again. Disablement revokes sessions and outstanding links. Permission edits also revoke sessions; each request independently reloads membership. The last active admin cannot be disabled or demoted, including concurrent requests.

For a lost administrator password, a trusted operator can use the same command with `--mode recover`, the exact `--verified-user-id` and existing email. It does not change role or reactivate disabled identities. For a disabled final administrator caused by manual database corruption, restore audited state using a separately reviewed database incident procedure; do not add a public recovery endpoint.

Audit events contain operator identity/reason or stable employee actor ID and display snapshot, cooperative, action and safe changes. They contain no password hashes or tokens. Legacy OIDC sessions and endpoints are no longer accepted; every migrated user must be explicitly linked.

Rate limits are per-process, per-IP (20 login/password attempts per 15 minutes). Deploy a shared rate-limit store or enforce equivalent gateway throttling before horizontally scaling the API. The app trusts one reverse proxy hop; only expose the API through the intended proxy. Do not log request/response bodies. Existing request logger records only method, query-free path and status.

Contracts and exact additive schema are in `docs/account-contract.md`. The migration must populate effective role permissions for existing memberships; unknown historical facts must remain unknown.

## Authentication regression tests

After migration, run in a dedicated test database:

`pnpm --filter @workspace/api-server exec tsx --test src/lib/auth.test.ts src/lib/auth.integration.test.ts`

Additional regression suites:

`pnpm --filter @workspace/api-server exec tsx --test src/lib/trace-domain.test.ts src/lib/trace-storage.test.ts src/lib/account-security.test.ts`

`pnpm run typecheck`

`pnpm --filter @workspace/api-server exec tsx --test src/lib/registration.test.ts`

`pnpm --filter @workspace/api-server exec tsx --test --test-concurrency=1 src/lib/manager-setup.test.ts src/lib/registration.test.ts src/lib/auth.integration.test.ts`

The registration suite creates only uniquely named test identities in the existing cooperative, never modifies source records, and removes all its fixture identities/audit/sessions. It verifies pending login, permission denial, protected legacy-email identities, duplicate requests, administrator approval, CSRF and rate limiting.

The integration suite creates isolated fixture cooperatives and cleans them up; it tests endpoint isolation, strict origin checks, role denial, activation/reset hashing/expiry/replay, session revocation, concurrent last-admin protection, trusted bootstrap races and explicit stable-ID linking. Do not run against production. No workflow restart or UI is needed for these tests.

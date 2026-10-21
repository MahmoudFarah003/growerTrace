# Private account contract (task 3)

All endpoints below are under `/api`. Mutation requests require an exact same-origin `Origin` header (configure `APP_ORIGIN` in production). Password/session/setup cookies are HttpOnly, Secure, SameSite=Strict; the short-lived OIDC flow cookie is SameSite=Lax for the provider callback. There are no public administrator/cooperative creation endpoints. Replit OIDC is used only to verify the original manager once during setup, never for ordinary sign-in.

- GET `/auth/setup/replit` starts one-time verification with PKCE/state/nonce. The callback at `/auth/setup/replit/callback` accepts only the exact original Replit subject of an eligible existing administrator. It sets a private setup cookie and redirects to `/setup` without a token in the URL.
- GET `/auth/setup-status` → `{setupRequired,cooperativeName,setupVerified}`. Reveals no staff identities or tokens; setupVerified requires a valid server-side setup token behind the HttpOnly cookie.
- POST `/auth/setup` `{name,email,password,token?}` → `{ok:true}`. Normally uses the verified HttpOnly setup cookie. Optional token supports an operator's private recovery link. Both are one-hour single-use `admin_setup` authorization bound to an existing active administrator of cooperative 1 with no credentials. Preserves the stable identity and all existing business data; no automatic sign-in or new cooperative.
- POST `/auth/register` `{name,email,password}` → HTTP 202 `{ok:true}`. Available only after manager activation (otherwise 409): creates a pending account for cooperative 1 only, with zero permissions. No session is issued. The person can sign in to a waiting screen; an administrator must verify identity and assign permissions before access. Duplicate emails (including legacy users) receive the same response without changing/linking any identity. Limited to five requests per hour/IP.

- GET `/auth/user` → `{user:null | {id,email,firstName,lastName,profileImageUrl,name,role,cooperativeId,permissions}}`
- POST `/auth/login` `{email,password}` → `{user}`; generic 401 on failure
- POST `/auth/logout` → `{ok:true}`
- POST `/auth/password` `{token,password}` → `{ok:true}`; activation/reset completion, no automatic login
- GET `/admin/cooperative` → `{cooperative:{id,name,profile}}`
- PATCH `/admin/cooperative` `{name,profile}` → `{cooperative}`
- GET `/admin/employees` → `{employees:[{userId,email,name,role,permissions,active,hasPassword}]}`
- POST `/admin/employees` `{email,name,role,permissions?}` → `{userId,activationUrl}` (URL shown once, share privately)
- PATCH `/admin/employees/:userId` `{name?,role?,permissions?,active?}` → `{ok:true}`
- POST `/admin/employees/:userId/reset` → `{activationUrl}` (invalidates password and existing sessions immediately)
- GET `/admin/audit` → `{events:[...]}` newest 200 structured events

Activation URL uses `/activate#token=...` (fragment, never query string). Password 12–128 characters, at most 72 UTF-8 bytes (bcrypt limit). Roles: admin, receiver, evaluator, accountant, shipping, pending. Permissions: read, farmers.create, farmers.edit, deliveries.create, deliveries.edit, evaluation, approval, finance, shipping, export, admin. An admin always has all permissions; only role admin may hold admin permission. Empty custom permissions allowed.

## Exact identity SQL schema for migration worker

Identity schema will be in `lib/db/src/schema/identity.ts`; please create SQL migration (this worker does NOT create SQL). Existing users and sessions unchanged.

- `cooperatives`: id SERIAL PRIMARY KEY, name TEXT NOT NULL, profile JSONB NOT NULL DEFAULT '{}'.
- `cooperative_memberships`: user_id TEXT PRIMARY KEY REFERENCES users(id), cooperative_id INTEGER NOT NULL REFERENCES cooperatives(id), name TEXT NOT NULL, role TEXT NOT NULL, permissions JSONB NOT NULL DEFAULT '[]', active BOOLEAN NOT NULL DEFAULT true. One tenant per identity in this release.
- `credentials`: user_id TEXT PRIMARY KEY REFERENCES users(id), email TEXT NOT NULL UNIQUE (normalized lowercase/trim), password_hash TEXT nullable.
- `account_tokens`: token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), purpose TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, consumed_at TIMESTAMPTZ nullable.
- `structured_audit`: id SERIAL PRIMARY KEY, cooperative_id INTEGER NOT NULL REFERENCES cooperatives(id), actor_id TEXT nullable, actor_name TEXT nullable, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT nullable, before JSONB nullable, after JSONB nullable, created_at TIMESTAMPTZ NOT NULL DEFAULT now().

`req.user` is freshly resolved from active membership on every request; legacy OIDC session JSON is rejected. New session JSON is `{userId,kind:"password"}`. Session database primary keys are SHA-256 hashes of random cookie values. Session revocation matches sess->>'userId'. All admin membership changes serialize on the cooperative row lock to protect the final active administrator.

Default role permissions: receiver gets read and farmer/delivery create/edit; evaluator gets read/evaluation/approval; accountant gets read/finance/export; shipping gets read/shipping/export; pending gets none; admin gets all. On role change without an explicit permission list, defaults are applied. On a permissions-only edit, the role remains a display/legacy compatibility role, and the explicit list controls authorization.

`profile` is a string-to-string object (at most 30 fields, keys up to 50 characters, values up to 1000), e.g. address, phone, email, registrationNumber. Name is separately required, 1–200 trimmed characters. Admin mutations reject unknown top-level fields, including cooperative/actor IDs. Password reset links use the same activation screen and endpoint as initial invitations.

-- Run: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f lib/db/migrations/0002_cooperative_accounts.sql
-- Repeatable, additive, transactional. Never use drizzle push for this upgrade.
BEGIN;
SELECT pg_advisory_xact_lock(731032);
LOCK TABLE growers, deliveries, payments, buyer_crm, shipments, shipment_deliveries, trace_ledgers, users IN ACCESS EXCLUSIVE MODE;
CREATE TEMP TABLE source_snapshot(table_name text PRIMARY KEY, rows jsonb) ON COMMIT DROP;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['growers','deliveries','payments','buyer_crm','shipments','shipment_deliveries','trace_ledgers','users'] LOOP
    EXECUTE format('INSERT INTO source_snapshot SELECT %L, COALESCE(jsonb_agg(to_jsonb(r)-''cooperative_id'' ORDER BY (to_jsonb(r)-''cooperative_id'')::text),''[]''::jsonb) FROM %I r', t,t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM trace_ledgers WHERE id<>1) AND to_regclass('cooperatives') IS NULL THEN
    RAISE EXCEPTION 'Unexpected ledger IDs: explicit ownership mapping required';
  END IF;
  IF EXISTS (SELECT 1 FROM trace_ledgers l CROSS JOIN (VALUES ('growers'),('buyers'),('deliveries'),('payments'),('shipments')) k(key)
    WHERE COALESCE(jsonb_array_length(l.data->k.key),0)>0) THEN
    RAISE EXCEPTION 'Nonempty legacy business containers require explicit migration first';
  END IF;
  IF EXISTS (SELECT 1 FROM trace_ledgers l CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.data->'staff','[]')) s
    WHERE s->>'id' IS NULL OR s->>'name' IS NULL OR s->>'role' IS NULL OR s->>'role' NOT IN ('admin','receiver','evaluator','accountant','shipping','pending')
       OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id=s->>'id')) THEN
    RAISE EXCEPTION 'Unmapped or invalid legacy staff: verify existing identity before migrating';
  END IF;
  IF EXISTS (SELECT s->>'id' FROM trace_ledgers l CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.data->'staff','[]')) s GROUP BY s->>'id' HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Duplicate legacy staff identity';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS cooperatives (
  id serial PRIMARY KEY, name text NOT NULL, profile jsonb NOT NULL DEFAULT '{}'
);
INSERT INTO cooperatives(id,name) VALUES(1,'تعاونية تل الرمانة') ON CONFLICT(id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('cooperatives','id'), GREATEST((SELECT max(id) FROM cooperatives), (SELECT last_value FROM cooperatives_id_seq)));
CREATE TABLE IF NOT EXISTS cooperative_memberships (
  user_id text PRIMARY KEY REFERENCES users(id), cooperative_id integer NOT NULL REFERENCES cooperatives(id),
  name text NOT NULL, role text NOT NULL, permissions jsonb NOT NULL DEFAULT '[]', active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS credentials (
  user_id text PRIMARY KEY REFERENCES users(id), email text NOT NULL UNIQUE, password_hash text
);
CREATE TABLE IF NOT EXISTS account_tokens (
  token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), purpose text NOT NULL,
  expires_at timestamptz NOT NULL, consumed_at timestamptz
);
CREATE TABLE IF NOT EXISTS structured_audit (
  id serial PRIMARY KEY, cooperative_id integer NOT NULL REFERENCES cooperatives(id),
  actor_id text, actor_name text, action text NOT NULL, entity_type text NOT NULL,
  entity_id text, before jsonb, after jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
-- Copy stable identity/role without creating credentials or matching emails.
INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions)
SELECT s->>'id',l.id,s->>'name',s->>'role',
  COALESCE(s->'permissions', CASE s->>'role'
    WHEN 'admin' THEN '["read","farmers.create","farmers.edit","deliveries.create","deliveries.edit","evaluation","approval","finance","shipping","export","admin"]'::jsonb
    WHEN 'receiver' THEN '["read","farmers.create","deliveries.create","export"]'::jsonb
    WHEN 'evaluator' THEN '["read","evaluation","approval","export"]'::jsonb
    WHEN 'accountant' THEN '["read","finance","export"]'::jsonb
    WHEN 'shipping' THEN '["read","shipping","export"]'::jsonb
    ELSE '[]'::jsonb END)
FROM trace_ledgers l CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.data->'staff','[]')) s
ON CONFLICT(user_id) DO NOTHING;
DO $$
DECLARE t text; c text;
BEGIN
  FOREACH t IN ARRAY ARRAY['growers','deliveries','payments','buyer_crm','shipments','shipment_deliveries'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS cooperative_id integer',t);
    EXECUTE format('UPDATE %I SET cooperative_id=1 WHERE cooperative_id IS NULL',t);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN cooperative_id SET NOT NULL',t);
    c := t || '_cooperative_id_fkey';
    IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=t::regclass AND conname=c) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY(cooperative_id) REFERENCES cooperatives(id)',t,c);
    END IF;
  END LOOP;
  FOR t,c IN SELECT * FROM (VALUES ('growers','grower_id'),('deliveries','delivery_id'),('buyer_crm','buyer_id'),('shipments','shipment_id')) v(t,c) LOOP
    IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=t::regclass AND conname=t||'_tenant_id_key') THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I UNIQUE(cooperative_id,%I)',t,t||'_tenant_id_key',c);
    END IF;
  END LOOP;
END $$;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('deliveries','deliveries_tenant_grower_fkey','grower_id','growers','grower_id'),
    ('payments','payments_tenant_grower_fkey','grower_id','growers','grower_id'),
    ('shipments','shipments_tenant_buyer_fkey','buyer_id','buyer_crm','buyer_id'),
    ('shipment_deliveries','shipment_deliveries_tenant_shipment_fkey','shipment_id','shipments','shipment_id'),
    ('shipment_deliveries','shipment_deliveries_tenant_delivery_fkey','delivery_id','deliveries','delivery_id')
  ) v(t,n,c,ft,fc) LOOP
    IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=r.t::regclass AND conname=r.n) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY(cooperative_id,%I) REFERENCES %I(cooperative_id,%I)',r.t,r.n,r.c,r.ft,r.fc);
    END IF;
  END LOOP;
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='trace_ledgers'::regclass AND conname='trace_ledgers_id_fkey') THEN
    ALTER TABLE trace_ledgers ADD CONSTRAINT trace_ledgers_id_fkey FOREIGN KEY(id) REFERENCES cooperatives(id);
  END IF;
END $$;
-- Full equality, not counts/hashes: includes every original value, ID, relation,
-- workflow extension, ledger version, request, staff and audit entry.
DO $$
DECLARE r record; actual jsonb;
BEGIN
  FOR r IN SELECT * FROM source_snapshot LOOP
    EXECUTE format('SELECT COALESCE(jsonb_agg(to_jsonb(t)-''cooperative_id'' ORDER BY (to_jsonb(t)-''cooperative_id'')::text),''[]''::jsonb) FROM %I t',r.table_name) INTO actual;
    IF actual IS DISTINCT FROM r.rows THEN RAISE EXCEPTION 'Preservation verification failed: %',r.table_name; END IF;
  END LOOP;
END $$;
COMMIT;

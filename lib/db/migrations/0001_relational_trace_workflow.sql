-- Additive development migration. Existing source rows, precision and constraints
-- remain untouched. Publish manages the managed production schema diff.
BEGIN;
ALTER TABLE growers ADD COLUMN IF NOT EXISTS workflow jsonb;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS workflow jsonb;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS workflow jsonb;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS workflow jsonb;
ALTER TABLE shipment_deliveries ADD COLUMN IF NOT EXISTS allocated_weight_kg numeric(13,3);
-- Remove only EMPTY obsolete containers. A nonempty old ledger is deliberately
-- left intact; the adapter refuses to operate rather than discarding records.
UPDATE trace_ledgers
SET data = data - 'growers' - 'buyers' - 'deliveries' - 'payments' - 'shipments'
WHERE COALESCE(jsonb_array_length(data->'growers'),0) = 0
  AND COALESCE(jsonb_array_length(data->'buyers'),0) = 0
  AND COALESCE(jsonb_array_length(data->'deliveries'),0) = 0
  AND COALESCE(jsonb_array_length(data->'payments'),0) = 0
  AND COALESCE(jsonb_array_length(data->'shipments'),0) = 0;
COMMIT;

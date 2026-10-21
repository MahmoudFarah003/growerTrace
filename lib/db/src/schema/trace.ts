import { pgTable, integer, jsonb } from "drizzle-orm/pg-core";

// Transaction lock and auxiliary staff/prices/audit/version/idempotency only.
// Primary business records live in the relational cooperative tables.
export const traceLedgers = pgTable("trace_ledgers", {
  id: integer("id").primaryKey(),
  data: jsonb("data").notNull(),
});

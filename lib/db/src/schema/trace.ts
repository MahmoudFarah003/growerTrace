import { pgTable, integer, jsonb } from "drizzle-orm/pg-core";

// One transaction-locked cooperative ledger. References are checked by domain
// commands before commit; no arbitrary client state can be written.
export const traceLedgers = pgTable("trace_ledgers", {
  id: integer("id").primaryKey(),
  data: jsonb("data").notNull(),
});

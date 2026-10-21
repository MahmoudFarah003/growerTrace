import { pgTable, integer, jsonb } from "drizzle-orm/pg-core";
import { cooperativesTable } from "./identity";

// Transaction lock and auxiliary staff/prices/audit/version/idempotency only.
// Primary business records live in the relational cooperative tables.
export const traceLedgers = pgTable("trace_ledgers", {
  id: integer("id").primaryKey().references(() => cooperativesTable.id),
  data: jsonb("data").notNull(),
});

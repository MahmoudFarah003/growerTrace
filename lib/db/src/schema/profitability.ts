import { sql } from "drizzle-orm";
import { pgTable, integer, varchar, text, numeric, timestamp, date, foreignKey, unique, check } from "drizzle-orm/pg-core";
import { cooperativesTable } from "./identity";
import { usersTable } from "./auth";
import { shipments } from "./cooperative";

// Only the two approved additive tables. Numeric values use Drizzle's string mode.
const attribution = () => ({
  enteredBy: varchar("entered_by").notNull().references(() => usersTable.id),
  enteredAt: timestamp("entered_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: varchar("updated_by").references(() => usersTable.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  revision: integer("revision").notNull().default(1),
  notes: text("notes"),
});
export const shipmentSales = pgTable("shipment_sales", {
  saleId: integer("sale_id").generatedAlwaysAsIdentity().primaryKey(),
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  shipmentId: integer("shipment_id").notNull(),
  saleAmount: numeric("sale_amount", { precision: 18, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  exchangeRateToIls: numeric("exchange_rate_to_ils", { precision: 18, scale: 8 }).notNull(),
  ...attribution(),
}, t => [
  unique("shipment_sales_tenant_shipment_key").on(t.cooperativeId, t.shipmentId),
  foreignKey({ name: "shipment_sales_tenant_shipment_fkey", columns: [t.cooperativeId, t.shipmentId], foreignColumns: [shipments.cooperativeId, shipments.shipmentId] }),
  check("shipment_sales_sale_amount_check", sql`${t.saleAmount} >= 0`),
  check("shipment_sales_currency_check", sql`${t.currency} IN ('EUR','SEK','GBP','CHF','USD','ILS')`),
  check("shipment_sales_exchange_rate_to_ils_check", sql`${t.exchangeRateToIls} > 0`),
  check("shipment_sales_ils_rate_check", sql`${t.currency} <> 'ILS' OR ${t.exchangeRateToIls} = 1`),
  check("shipment_sales_revision_check", sql`${t.revision} > 0`),
]);
export const coopCosts = pgTable("coop_costs", {
  costId: integer("cost_id").generatedAlwaysAsIdentity().primaryKey(),
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  shipmentId: integer("shipment_id"),
  description: text("description").notNull(),
  amountIls: numeric("amount_ils", { precision: 18, scale: 2 }).notNull(),
  costDate: date("cost_date", { mode: "string" }).notNull(),
  ...attribution(),
}, t => [
  foreignKey({ name: "coop_costs_tenant_shipment_fkey", columns: [t.cooperativeId, t.shipmentId], foreignColumns: [shipments.cooperativeId, shipments.shipmentId] }),
  check("coop_costs_description_check", sql`length(btrim(${t.description})) > 0`),
  check("coop_costs_amount_ils_check", sql`${t.amountIls} >= 0`),
  check("coop_costs_revision_check", sql`${t.revision} > 0`),
]);

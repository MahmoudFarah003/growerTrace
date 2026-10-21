import { pgTable, integer, text, numeric, boolean, date, jsonb, primaryKey, foreignKey, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { cooperativesTable } from "./identity";

// Source columns reflect the pre-existing cooperative schema exactly.
// Nullable workflow columns are additive, never a replacement for source data.
export const growers = pgTable("growers", {
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  growerId: integer("grower_id").primaryKey(),
  growerName: text("grower_name").notNull(),
  village: text("village"),
  hectares: numeric("hectares", { precision: 8, scale: 2 }),
  workflow: jsonb("workflow"),
}, table => [unique("growers_tenant_id_key").on(table.cooperativeId, table.growerId)]);
export const deliveries = pgTable("deliveries", {
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  deliveryId: integer("delivery_id").primaryKey(),
  growerId: integer("grower_id").notNull(),
  deliveryDate: date("delivery_date", { mode: "string" }),
  grossWeightKg: numeric("gross_weight_kg", { precision: 10, scale: 2 }),
  deliveryValueIls: numeric("delivery_value_ils", { precision: 12, scale: 2 }),
  grade: text("grade"),
  graderName: text("grader_name"),
  legible: boolean("legible"),
  notes: text("notes"),
  workflow: jsonb("workflow"),
}, table => [
  unique("deliveries_tenant_id_key").on(table.cooperativeId, table.deliveryId),
  check("deliveries_delivery_value_ils_check", sql`${table.deliveryValueIls} >= 0`),
  foreignKey({ name: "deliveries_tenant_grower_fkey", columns: [table.cooperativeId, table.growerId], foreignColumns: [growers.cooperativeId, growers.growerId] }),
  foreignKey({ name: "deliveries_grower_id_fkey", columns: [table.growerId], foreignColumns: [growers.growerId] }),
]);
export const payments = pgTable("payments", {
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  paymentId: integer("payment_id").primaryKey(),
  growerId: integer("grower_id").notNull(),
  season: text("season"),
  calculatedShareKg: numeric("calculated_share_kg", { precision: 10, scale: 2 }),
  amountIls: numeric("amount_ils", { precision: 12, scale: 2 }),
  paidDate: date("paid_date", { mode: "string" }),
  disputeFlag: boolean("dispute_flag"),
  disputeNotes: text("dispute_notes"),
  workflow: jsonb("workflow"),
}, table => [
  foreignKey({ name: "payments_tenant_grower_fkey", columns: [table.cooperativeId, table.growerId], foreignColumns: [growers.cooperativeId, growers.growerId] }),
  foreignKey({ name: "payments_grower_id_fkey", columns: [table.growerId], foreignColumns: [growers.growerId] }),
]);
export const buyers = pgTable("buyer_crm", {
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  buyerId: integer("buyer_id").primaryKey(),
  buyerName: text("buyer_name").notNull(),
  country: text("country"),
  contractStatus: text("contract_status"),
  requiresCertification: boolean("requires_certification"),
  contactEmail: text("contact_email"),
  notes: text("notes"),
}, table => [unique("buyer_crm_tenant_id_key").on(table.cooperativeId, table.buyerId)]);
export const shipments = pgTable("shipments", {
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  shipmentId: integer("shipment_id").primaryKey(),
  shipDate: date("ship_date", { mode: "string" }),
  buyerId: integer("buyer_id"),
  destinationCountry: text("destination_country"),
  totalWeightKg: numeric("total_weight_kg", { precision: 12, scale: 2 }),
  certificationRequired: boolean("certification_required"),
  workflow: jsonb("workflow"),
}, table => [
  unique("shipments_tenant_id_key").on(table.cooperativeId, table.shipmentId),
  foreignKey({ name: "shipments_tenant_buyer_fkey", columns: [table.cooperativeId, table.buyerId], foreignColumns: [buyers.cooperativeId, buyers.buyerId] }),
  foreignKey({ name: "shipments_buyer_id_fkey", columns: [table.buyerId], foreignColumns: [buyers.buyerId] }),
]);
export const shipmentDeliveries = pgTable("shipment_deliveries", {
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  shipmentId: integer("shipment_id").notNull(),
  deliveryId: integer("delivery_id").notNull(),
  allocatedWeightKg: numeric("allocated_weight_kg", { precision: 13, scale: 3 }),
}, table => [
  foreignKey({ name: "shipment_deliveries_tenant_shipment_fkey", columns: [table.cooperativeId, table.shipmentId], foreignColumns: [shipments.cooperativeId, shipments.shipmentId] }),
  foreignKey({ name: "shipment_deliveries_tenant_delivery_fkey", columns: [table.cooperativeId, table.deliveryId], foreignColumns: [deliveries.cooperativeId, deliveries.deliveryId] }),
  primaryKey({ name: "shipment_deliveries_pkey", columns: [table.shipmentId, table.deliveryId] }),
  foreignKey({ name: "shipment_deliveries_shipment_id_fkey", columns: [table.shipmentId], foreignColumns: [shipments.shipmentId] }),
  foreignKey({ name: "shipment_deliveries_delivery_id_fkey", columns: [table.deliveryId], foreignColumns: [deliveries.deliveryId] }),
]);

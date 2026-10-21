import { boolean, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const cooperativesTable = pgTable("cooperatives", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  profile: jsonb("profile").$type<Record<string, string>>().notNull().default({}),
});
export const cooperativeMembershipsTable = pgTable("cooperative_memberships", {
  userId: text("user_id").primaryKey().references(() => usersTable.id),
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  name: text("name").notNull(),
  role: text("role").notNull(),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  active: boolean("active").notNull().default(true),
});
export const credentialsTable = pgTable("credentials", {
  userId: text("user_id").primaryKey().references(() => usersTable.id),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
});
export const accountTokensTable = pgTable("account_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => usersTable.id),
  purpose: text("purpose").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});
export const structuredAuditTable = pgTable("structured_audit", {
  id: serial("id").primaryKey(),
  cooperativeId: integer("cooperative_id").notNull().references(() => cooperativesTable.id),
  actorId: text("actor_id"),
  actorName: text("actor_name"),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

import { defineConfig } from "drizzle-kit";
import path from "path";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  tablesFilter: ["users", "sessions", "cooperatives", "cooperative_memberships", "credentials", "account_tokens", "structured_audit", "trace_ledgers", "growers", "deliveries", "payments", "buyer_crm", "shipments", "shipment_deliveries"],
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});

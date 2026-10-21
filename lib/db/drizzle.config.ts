import { defineConfig } from "drizzle-kit";
import path from "path";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  // Legacy cooperative tables predate this codebase and must not be dropped.
  tablesFilter: ["users", "sessions", "trace_ledgers"],
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});

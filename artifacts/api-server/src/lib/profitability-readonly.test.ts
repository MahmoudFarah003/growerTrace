import { test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { GetProfitabilityReportResponse } from "@workspace/api-zod";
import { readProfitability, profitabilityTotalsSql } from "./profitability";

// Explicit opt-in. PostgreSQL enforces READ ONLY; never creates fixtures or records.
test("profitability report reads the live schema and calculates partial sales without writing", {
  skip: process.env.PROFITABILITY_READONLY_TEST !== "1",
}, async () => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN READ ONLY");
    const tenant = (await c.query("SELECT id FROM cooperatives ORDER BY id LIMIT 1")).rows[0];
    assert.ok(tenant);
    const report = GetProfitabilityReportResponse.parse(await readProfitability(c, tenant.id));
    const counts = (await c.query(`SELECT
      (SELECT count(*)::int FROM shipment_sales WHERE cooperative_id=$1) sales,
      (SELECT count(*)::int FROM coop_costs WHERE cooperative_id=$1) costs`, [tenant.id])).rows[0];
    assert.equal(report.salesCount, counts.sales);
    assert.equal(report.costCount, counts.costs);
    if (counts.sales === 0) {
      assert.equal(report.totals.salesIls, null);
      assert.equal(report.totals.surplusIls, null);
      assert.ok(report.shipments.every(s => s.sale === null));
    }
    // CTE-only fixtures shadow table names for this SELECT, not stored records.
    const fixtures = `WITH shipment_sales AS (
      SELECT 1 AS cooperative_id, 100::numeric AS sale_amount, 3.5::numeric AS exchange_rate_to_ils
    ), payments AS (
      SELECT 1 AS cooperative_id, 700::numeric AS amount_ils, 9::numeric AS calculated_share_kg
    ), coop_costs AS (
      SELECT 1 AS cooperative_id, 10::numeric AS amount_ils
    ), shipments AS (
      SELECT 1 AS cooperative_id, x::numeric AS total_weight_kg FROM (VALUES (100),(200)) v(x)
    ), `;
    const partial = (await c.query(profitabilityTotalsSql.replace(/^\s*WITH\s+/, fixtures), [1])).rows[0];
    assert.equal(partial.sales, "350.00");
    assert.equal(partial.payments, "700.00");
    assert.equal(partial.costs, "10.00");
    assert.equal(partial.surplus, "-360.00", "Unentered shipment sales must not suppress the preliminary surplus");
    assert.equal(partial.shipped_weight, "300");
    assert.equal(partial.payment_weight, "9");
    await c.query("ROLLBACK");
  } finally {
    await c.query("ROLLBACK");
    c.release();
    await pool.end();
  }
});

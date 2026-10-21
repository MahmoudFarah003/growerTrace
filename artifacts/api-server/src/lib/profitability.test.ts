import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { profitabilityMutation, parseProfitabilityInput, profitabilityTotalsSql, readProfitability, validCalendarDate } from "./profitability";
import { withoutLegacyMoney } from "./official-money-policy";

// All SQL goes to this in-memory boundary. No connections, fixtures or DB writes.
const identity = { id: "admin", cooperativeId: 7 };
const saleInput = () => ({ shipmentId: 41, saleAmount: "12.34", currency: "EUR", exchangeRateToIls: "3.12345678", notes: null, requestId: randomUUID() });
const costInput = () => ({ shipmentId: null, description: "نقل", amountIls: "12.34", costDate: "2026-10-31", notes: null, requestId: randomUUID() });
const status = (n: number) => (e: unknown) => e instanceof Error && "status" in e && e.status === n;
type Row = Record<string, any>;
function fixture() {
  let sales: Row[] = [], costs: Row[] = [], events: Row[] = [];
  let snapshot: { sales: Row[]; costs: Row[]; events: Row[] } | undefined;
  const state = {
    role: "admin", active: true, failAudit: false, hasShipment: true,
    queries: [] as { sql: string; values: unknown[] }[],
  };
  const c = { async query(sql: string, values: any[] = []) {
    state.queries.push({ sql, values });
    if (sql === "BEGIN") snapshot = structuredClone({ sales, costs, events });
    else if (sql === "COMMIT") snapshot = undefined;
    else if (sql === "ROLLBACK" && snapshot) {
      ({ sales, costs, events } = snapshot); snapshot = undefined;
    } else if (sql.includes("FROM cooperative_memberships")) {
      assert.match(sql, /user_id=\$1 AND cooperative_id=\$2 AND active=true/);
      return { rows: state.active && values[0] === identity.id && values[1] === identity.cooperativeId
        ? [{ user_id: identity.id, name: "مدير", role: state.role, permissions: ["read", "finance", "admin"] }] : [] };
    } else if (sql.includes("FROM shipments")) {
      assert.match(sql, /cooperative_id=\$1 AND shipment_id=\$2/);
      return { rows: state.hasShipment && values[0] === 7 && values[1] === 41 ? [{ shipment_id: 41 }] : [] };
    } else if (sql.includes("FROM structured_audit")) {
      assert.match(sql, /cooperative_id=\$1 AND actor_id=\$2 AND action IN \('shipment.sale.create','shipment.sale.update','coop.cost.create','coop.cost.update'\)/);
      return { rows: events.filter(e => e.cooperative_id === values[0] && e.actor_id === values[1] && e.after.requestId === values[2]) };
    } else if (sql.includes("FROM shipment_sales") || sql.includes("FROM coop_costs")) {
      const records = sql.includes("FROM shipment_sales") ? sales : costs;
      const key = sql.includes("shipment_id=$2") ? "shipment_id" : sql.includes("FROM shipment_sales") ? "sale_id" : "cost_id";
      assert.match(sql, /WHERE cooperative_id=\$1 AND /);
      assert.match(sql, /FOR UPDATE/);
      return { rows: structuredClone(records.filter(r => r.cooperative_id === values[0] && String(r[key]) === String(values[1]))) };
    } else if (/^(INSERT INTO|UPDATE) (shipment_sales|coop_costs)/.test(sql)) {
      const sale = sql.includes("shipment_sales");
      const update = sql.startsWith("UPDATE");
      const records = sale ? sales : costs;
      const key = sale ? "sale_id" : "cost_id";
      const existing = update ? records.find(r => r.cooperative_id === values[0] && r[key] === values[sale ? 1 : 7])! : undefined;
      if (sale) assert.match(sql, /RETURNING \*, ROUND\(sale_amount \* exchange_rate_to_ils, 2\)::text AS sale_value_ils/);
      const money = (s: string, places: number) => BigInt(s.replace(".", "").padEnd(s.includes(".") ? s.length - 1 + places - (s.length - s.indexOf(".") - 1) : s.length + places, "0"));
      let saleValue: string | undefined;
      if (sale) {
        const cents = (money(values[2], 2) * money(values[4], 8) + 50000000n) / 100000000n;
        saleValue = `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
      }
      const row = {
        ...(existing ?? { [key]: records.length + 1, cooperative_id: values[0], entered_by: identity.id,
          entered_at: new Date("2026-10-01T12:00:00Z"), updated_by: null, updated_at: null, revision: 1 }),
        ...(sale ? { shipment_id: update ? existing!.shipment_id : values[1], sale_amount: values[2], currency: values[3],
          exchange_rate_to_ils: values[4], sale_value_ils: saleValue, notes: values[5] }
          : { shipment_id: values[1], description: values[2], amount_ils: values[3], cost_date: values[4], notes: values[5] }),
        ...(update ? { updated_by: identity.id, updated_at: new Date("2026-10-02T12:00:00Z"), revision: existing!.revision + 1 } : {}),
      };
      if (existing) Object.assign(existing, row); else records.push(row);
      return { rows: [structuredClone(row)] };
    } else if (sql.startsWith("INSERT INTO structured_audit")) {
      if (state.failAudit) throw new Error("audit unavailable");
      events.push({ cooperative_id: values[0], actor_id: values[1], action: values[3], entity_type: values[4], entity_id: values[5],
        before: values[6] == null ? null : JSON.parse(values[6]), after: JSON.parse(values[7]) });
    } else if (!sql.includes("FROM cooperatives") && !["COMMIT", "ROLLBACK"].includes(sql)) {
      assert.fail(`Unexpected SQL: ${sql}`);
    }
    return { rows: [] };
  } } as unknown as PoolClient;
  return { c, state, sales: () => sales, costs: () => costs, events: () => events };
}

test("strict decimal strings, manual FX, notes, dates and authority fields", () => {
  const valid = saleInput();
  for (const change of [
    { saleAmount: "-1" }, { saleAmount: "NaN" }, { saleAmount: 12 }, { saleAmount: "1e2" },
    { saleAmount: "1.001" }, { saleAmount: "10000000000000000" }, { exchangeRateToIls: "0" },
    { exchangeRateToIls: "1.000000001" }, { exchangeRateToIls: "10000000000" },
    { currency: "CAD" }, { currency: "ILS", exchangeRateToIls: "1.01" },
    { notes: "x".repeat(1001) }, { enteredBy: "spoof" }, { requestId: "bad" },
  ]) assert.throws(() => parseProfitabilityInput("shipment.sale.create", { ...valid, ...change }), status(400));
  const large = parseProfitabilityInput("shipment.sale.create", { ...valid, saleAmount: "9999999999999999.99", exchangeRateToIls: "9999999999.99999999" });
  assert.equal("saleAmount" in large && large.saleAmount, "9999999999999999.99");
  assert.doesNotThrow(() => parseProfitabilityInput("shipment.sale.create", { ...valid, saleAmount: "0", currency: "ILS", exchangeRateToIls: "1.00000000" }));
  for (const costDate of ["2026-02-29", "2024-02-30", "2026-04-31", "0000-01-01", "2026-1-01", "2026-01-01T00:00:00Z"])
    assert.throws(() => parseProfitabilityInput("coop.cost.create", { ...costInput(), costDate }), status(400));
  assert.equal(validCalendarDate("2024-02-29"), true);
  for (const change of [{ description: " " }, { description: "x".repeat(501) }, { amountIls: "-0.01" }])
    assert.throws(() => parseProfitabilityInput("coop.cost.create", { ...costInput(), ...change }), status(400));
  for (const reason of ["", "  ", "x".repeat(1001)])
    assert.throws(() => parseProfitabilityInput("coop.cost.update", { ...costInput(), reason, revision: 1 }), status(400));
  assert.throws(() => parseProfitabilityInput("shipment.sale.update", { ...valid, revision: 1, reason: "تصحيح" }), status(400), "shipment reassignment forbidden");
});

test("sales create/edit snapshots preserve original currency, numeric conversion and attribution", async () => {
  const f = fixture();
  const first = await profitabilityMutation(f.c, identity, "shipment.sale.create", saleInput());
  assert.equal("saleValueIls" in first && first.saleValueIls, "38.54");
  assert.equal(first.enteredAt, "2026-10-01T12:00:00.000Z");
  const update = { saleAmount: "20.00", currency: "ILS", exchangeRateToIls: "1", notes: "تصحيح", reason: "تصحيح موثق", revision: 1, requestId: randomUUID() };
  const changed = await profitabilityMutation(f.c, identity, "shipment.sale.update", update, 1);
  assert.equal(changed.revision, 2);
  assert.equal("saleValueIls" in changed && changed.saleValueIls, "20.00");
  const event = f.events()[1];
  for (const key of ["saleAmount", "currency", "exchangeRateToIls", "saleValueIls"]) {
    assert.ok(key in event.before);
    assert.ok(key in event.after);
  }
  assert.equal(event.after.reason, update.reason);
  assert.deepEqual(event.after.requestPayload, update);
  assert.equal(event.before.saleValueIls, "38.54");
  assert.equal(event.after.saleValueIls, "20.00");
  const safe = withoutLegacyMoney({ ...event, action: event.action as string });
  assert.deepEqual(safe, event);
  assert.notEqual((safe as Row).after, event.after);
  assert.ok(f.state.queries.some(q => q.sql === "SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE"));
  assert.equal(f.state.queries.some(q => /^(INSERT INTO|UPDATE|DELETE FROM) payments/.test(q.sql)), false);
  assert.equal(f.state.queries.some(q => /^DELETE/.test(q.sql)), false);
});

test("admin ROLE required even when nonadmin permissions claim admin; inactive membership denied", async () => {
  for (const role of ["accountant", "receiver", "shipping", "evaluator", "pending"]) {
    const f = fixture(); f.state.role = role;
    await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.create", saleInput()), status(403));
    assert.equal(f.sales().length, 0); assert.equal(f.events().length, 0);
  }
  const f = fixture(); f.state.active = false;
  await assert.rejects(profitabilityMutation(f.c, identity, "coop.cost.create", costInput()), status(403));
});

test("cross-tenant shipment and edited resource lookups reject with no writes", async () => {
  const f = fixture();
  for (const action of ["shipment.sale.create", "coop.cost.create"] as const)
    await assert.rejects(profitabilityMutation(f.c, identity, action, action.startsWith("shipment") ? { ...saleInput(), shipmentId: 999 } : { ...costInput(), shipmentId: 999 }), status(404));
  await assert.rejects(profitabilityMutation(f.c, identity, "coop.cost.update", { ...costInput(), reason: "تصحيح", revision: 1 }, 999), status(404));
  assert.equal(f.sales().length + f.costs().length + f.events().length, 0);
});

test("duplicate shipment sale and optimistic stale revisions return 409", async () => {
  const f = fixture();
  await profitabilityMutation(f.c, identity, "shipment.sale.create", saleInput());
  await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.create", saleInput()), status(409));
  await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.update", {
    saleAmount: "20", currency: "ILS", exchangeRateToIls: "1", notes: null, revision: 2, reason: "تصحيح", requestId: randomUUID(),
  }, 1), status(409));
  assert.equal(f.sales().length, 1); assert.equal(f.events().length, 1);
});

test("idempotency is strict across complete payload, action and resource, and survives later revisions", async () => {
  const f = fixture(), input = saleInput();
  const first = await profitabilityMutation(f.c, identity, "shipment.sale.create", input);
  assert.deepEqual(await profitabilityMutation(f.c, identity, "shipment.sale.create", input), first);
  await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.create", { ...input, saleAmount: "12.35" }), status(409));
  const update = { saleAmount: "15", currency: "EUR", exchangeRateToIls: "3", notes: null, reason: "تصحيح", revision: 1, requestId: randomUUID() };
  const changed = await profitabilityMutation(f.c, identity, "shipment.sale.update", update, 1);
  assert.deepEqual(await profitabilityMutation(f.c, identity, "shipment.sale.update", update, 1), changed);
  assert.deepEqual(await profitabilityMutation(f.c, identity, "shipment.sale.create", input), changed);
  await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.update", { ...update, reason: "سبب مختلف" }, 1), status(409));
  assert.equal(f.events().length, 2);
});

test("idempotency cannot borrow another actor, tenant, action or edited cost resource", async () => {
  const f = fixture(), input = costInput();
  await profitabilityMutation(f.c, identity, "coop.cost.create", input);
  const second = { ...costInput(), requestId: randomUUID() };
  await profitabilityMutation(f.c, identity, "coop.cost.create", second);
  const update = { ...costInput(), revision: 1, reason: "تصحيح" };
  await profitabilityMutation(f.c, identity, "coop.cost.update", update, 1);
  await assert.rejects(profitabilityMutation(f.c, identity, "coop.cost.update", update, 2), status(409));
  // Same UUID on a different action must not create a sale.
  await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.create", { ...saleInput(), requestId: input.requestId }), status(409));
  const foreign = { ...f.events()[0], actor_id: "someone-else", after: { ...f.events()[0].after, requestId: randomUUID() } };
  f.events().push(foreign);
  await profitabilityMutation(f.c, identity, "coop.cost.create", { ...costInput(), requestId: foreign.after.requestId });
  const tenantForeign = { ...f.events()[0], cooperative_id: 99, after: { ...f.events()[0].after, requestId: randomUUID() } };
  f.events().push(tenantForeign);
  await profitabilityMutation(f.c, identity, "coop.cost.create", { ...costInput(), requestId: tenantForeign.after.requestId });
  assert.equal(f.costs().length, 4);
  assert.equal(f.sales().length, 0);
});

test("general and shipment costs create/edit with revision, strict replay and audit rollback", async () => {
  const f = fixture(), input = costInput();
  const created = await profitabilityMutation(f.c, identity, "coop.cost.create", input);
  assert.deepEqual(await profitabilityMutation(f.c, identity, "coop.cost.create", input), created);
  assert.equal("shipmentId" in created && created.shipmentId, null);
  const update = { ...costInput(), shipmentId: 41, revision: 1, reason: "فاتورة مصححة" };
  const changed = await profitabilityMutation(f.c, identity, "coop.cost.update", update, 1);
  assert.equal(changed.revision, 2);
  assert.equal(changed.shipmentId, 41);
  await assert.rejects(profitabilityMutation(f.c, identity, "coop.cost.update", { ...update, requestId: randomUUID() }, 1), status(409));
  f.state.failAudit = true;
  await assert.rejects(profitabilityMutation(f.c, identity, "coop.cost.update", { ...update, amountIls: "99", revision: 2, requestId: randomUUID() }, 1), /audit unavailable/);
  assert.equal(f.costs()[0].amount_ils, "12.34"); assert.equal(f.costs()[0].revision, 2);
  await assert.rejects(profitabilityMutation(f.c, identity, "coop.cost.create", costInput()), /audit unavailable/);
  assert.equal(f.costs().length, 1); assert.equal(f.events().length, 2);
});

test("audit failure rolls back sale creation and edit atomically", async () => {
  const f = fixture();
  f.state.failAudit = true;
  await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.create", saleInput()), /audit unavailable/);
  assert.equal(f.sales().length, 0); assert.equal(f.events().length, 0);
  f.state.failAudit = false;
  await profitabilityMutation(f.c, identity, "shipment.sale.create", saleInput());
  f.state.failAudit = true;
  await assert.rejects(profitabilityMutation(f.c, identity, "shipment.sale.update", {
    saleAmount: "88", currency: "ILS", exchangeRateToIls: "1", notes: null, revision: 1, reason: "تصحيح", requestId: randomUUID(),
  }, 1), /audit unavailable/);
  assert.equal(f.sales()[0].sale_amount, "12.34"); assert.equal(f.sales()[0].revision, 1);
});

test("totals SQL preserves per-row rounding, all official payments, independent weights and missing financial NULLs", () => {
  assert.match(profitabilityTotalsSql, /SUM\(ROUND\(sale_amount \* exchange_rate_to_ils, 2\)\)/);
  assert.match(profitabilityTotalsSql, /COALESCE\(SUM\(amount_ils\),0\)/);
  assert.match(profitabilityTotalsSql, /SUM\(calculated_share_kg\)/);
  assert.match(profitabilityTotalsSql, /SUM\(total_weight_kg\)/);
  assert.match(profitabilityTotalsSql, /s.n=0 OR s.missing>0 THEN NULL/);
  assert.match(profitabilityTotalsSql, /p.missing>0 THEN NULL/);
  assert.doesNotMatch(profitabilityTotalsSql, /s\.n\s*<\s*h\.n/, "Partial sales still produce the explicitly preliminary surplus");
  assert.doesNotMatch(profitabilityTotalsSql, /paid_date|season|JOIN|UPDATE|INSERT|DELETE/);
  assert.equal((profitabilityTotalsSql.match(/FROM coop_costs/g) ?? []).length, 1);
});

test("report distinguishes no sales from entered zero, emits missing financial/weight warnings without invented records", async () => {
  const now = new Date("2026-10-01T00:00:00Z");
  let sale = false, missing = false;
  const c = { async query(sql: string, values: unknown[]) {
    assert.deepEqual(values, [7]);
    if (sql === profitabilityTotalsSql) return { rows: [{
      sales: sale ? "0.00" : null, payments: missing ? null : "0.00", costs: "0.00", surplus: sale && !missing ? "0.00" : null,
      shipped_weight: missing ? null : "100.00", payment_weight: missing ? null : "100.00",
      missing_sales: "0", missing_payments: missing ? "1" : "0", missing_shipment_weight: missing ? "1" : "0", missing_payment_weight: missing ? "1" : "0",
    }] };
    if (sql.includes("FROM shipments")) return { rows: [{ shipment_id: 41, ship_date: "2026-10-01", destination_country: null, total_weight_kg: missing ? null : "100.00" }] };
    if (sql.includes("FROM shipment_sales")) return { rows: sale ? [{ sale_id: 1, shipment_id: 41, sale_amount: "0.00", currency: "ILS", exchange_rate_to_ils: "1.00000000",
      sale_value_ils: "0.00", entered_by: "admin", entered_at: now, updated_by: null, updated_at: null, revision: 1, notes: null }] : [] };
    if (sql.includes("FROM coop_costs")) return { rows: [] };
    assert.fail("Unexpected SQL");
  } } as unknown as PoolClient;
  const empty = await readProfitability(c, 7);
  assert.equal(empty.salesCount, 0); assert.equal(empty.costCount, 0);
  assert.equal(empty.shipments[0].sale, null);
  assert.equal(empty.totals.salesIls, null); assert.equal(empty.totals.surplusIls, null); assert.equal(empty.totals.costsIls, "0.00");
  sale = true;
  const zero = await readProfitability(c, 7);
  assert.equal(zero.salesCount, 1); assert.equal(zero.totals.salesIls, "0.00"); assert.equal(zero.totals.surplusIls, "0.00");
  assert.equal(zero.warnings.length, 0);
  missing = true;
  const incomplete = await readProfitability(c, 7);
  assert.equal(incomplete.totals.growerPaymentsIls, null); assert.equal(incomplete.totals.surplusIls, null);
  assert.equal(incomplete.warnings.length, 3);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { paymentDisputeTransaction, parsePaymentDisputeInput } from "./payment-disputes";

// In-memory SQL boundary: these regression tests never connect to or write a database.
function fixture() {
  const identity = { id: "finance-user", cooperativeId: 7 };
  const payment = {
    payment_id: 41, cooperative_id: 7, dispute_flag: false, dispute_notes: "ملاحظة أصلية",
    amount_ils: "910.00", calculated_share_kg: "100.000", paid_date: "2026-08-01", workflow: { source: "original" },
  };
  type Event = {
    id: number; cooperative_id: number; actor_id: string; actor_name: string; action: string;
    entity_type: string; entity_id: string; before: Record<string, unknown>; after: Record<string, unknown>; created_at: Date;
  };
  let events: Event[] = [];
  let member: { user_id: string; name: string; role: string; permissions: string[] } | null =
    { user_id: identity.id, name: "المحاسب", role: "accountant", permissions: ["read", "finance"] };
  let snapshot: { payment: typeof payment; events: Event[] } | undefined;
  let failAudit = false;
  const queries: { sql: string; values: unknown[] }[] = [];
  const c = { async query(sql: string, values: unknown[] = []) {
    queries.push({ sql, values });
    if (sql === "BEGIN") snapshot = structuredClone({ payment, events });
    else if (sql === "ROLLBACK" && snapshot) {
      Object.assign(payment, snapshot.payment); events = snapshot.events; snapshot = undefined;
    } else if (sql === "COMMIT") snapshot = undefined;
    else if (sql.includes("FROM cooperative_memberships")) {
      assert.match(sql, /cooperative_id=\$2 AND active=true/);
      return { rows: member && values[0] === member.user_id && values[1] === 7 ? [member] : [] };
    } else if (sql.includes("FROM payments")) {
      assert.match(sql, /WHERE cooperative_id=\$1 AND payment_id=\$2 FOR UPDATE/);
      return { rows: values[0] === payment.cooperative_id && values[1] === payment.payment_id ? [structuredClone(payment)] : [] };
    } else if (sql.includes("FROM structured_audit")) {
      assert.match(sql, /WHERE cooperative_id=\$1 AND entity_type='payment' AND entity_id=\$2 AND action IN \(\$3,\$4\)/);
      return { rows: events.filter(e => e.cooperative_id === values[0] && e.entity_type === "payment" &&
        e.entity_id === values[1] && [values[2], values[3]].includes(e.action)).sort((a, b) => b.id - a.id) };
    } else if (sql.startsWith("UPDATE payments")) {
      assert.match(sql, /WHERE cooperative_id=\$1 AND payment_id=\$2/);
      assert.equal(values[0], 7); assert.equal(values[1], 41);
      assert.doesNotMatch(sql, /amount_ils|calculated_share_kg|paid_date|workflow/);
      payment.dispute_flag = sql.includes("dispute_flag=true");
      if (values.length === 3) payment.dispute_notes = values[2] as string;
    } else if (sql.includes("INSERT INTO structured_audit")) {
      if (failAudit) throw new Error("audit unavailable");
      events.push({
        id: events.length + 1, cooperative_id: values[0] as number, actor_id: values[1] as string,
        actor_name: values[2] as string, action: values[3] as string, entity_type: values[4] as string,
        entity_id: values[5] as string, before: JSON.parse(values[6] as string), after: JSON.parse(values[7] as string),
        created_at: new Date("2026-08-02T12:00:00.000Z"),
      });
    } else if (!sql.includes("FROM cooperatives")) throw new Error(`Unexpected SQL: ${sql}`);
    return { rows: [] };
  } } as unknown as PoolClient;
  return {
    c, identity, payment, queries, events: () => events,
    setMember: (value: typeof member) => { member = value; },
    failAudit: () => { failAudit = true; },
    get: () => paymentDisputeTransaction(c, identity, 41),
    update: (command: unknown) => paymentDisputeTransaction(c, identity, 41, command),
  };
}
const command = (revision: string, action: "open" | "close", reason = "سبب موثق") =>
  ({ revision, action, reason, requestId: randomUUID() });
const status = (expected: number) => (e: unknown) => e instanceof Error && "status" in e && e.status === expected;

test("open, close, reopen retain original notes/history without touching money, shares, paid date or workflow", async () => {
  const f = fixture();
  const before = structuredClone(f.payment);
  let resource = await f.get();
  assert.deepEqual(resource.history, []);
  assert.equal(resource.disputeNotes, before.dispute_notes);
  assert.equal(f.queries.filter(q => /UPDATE|INSERT/.test(q.sql) && !q.sql.includes("FOR UPDATE")).length, 0);
  resource = await f.update(command(resource.revision, "open", "  اعتراض أول  "));
  assert.equal(resource.disputeFlag, true);
  assert.equal(resource.disputeNotes, "اعتراض أول");
  assert.equal(resource.history[0].previousNotes, before.dispute_notes);
  resource = await f.update(command(resource.revision, "close", "أغلق بعد المراجعة"));
  assert.equal(resource.disputeFlag, false);
  assert.equal(resource.disputeNotes, "اعتراض أول");
  assert.equal(resource.history[0].reason, "أغلق بعد المراجعة");
  resource = await f.update(command(resource.revision, "open", "اعتراض ثان"));
  assert.deepEqual(resource.history.map(e => e.action), ["open", "close", "open"]);
  assert.equal(resource.history[0].previousNotes, "اعتراض أول");
  assert.equal(resource.history[2].previousNotes, before.dispute_notes);
  assert.equal(resource.history[0].actorName, "المحاسب");
  assert.equal(resource.history[0].createdAt, "2026-08-02T12:00:00.000Z");
  assert.deepEqual({ ...f.payment, dispute_flag: before.dispute_flag, dispute_notes: before.dispute_notes }, before);
  for (const event of f.events()) {
    assert.equal(event.actor_id, f.identity.id);
    assert.equal(event.entity_type, "payment");
    assert.equal(event.entity_id, "41");
    assert.deepEqual(Object.keys(event.before).sort(), ["disputeFlag", "disputeNotes"]);
    assert.deepEqual(Object.keys(event.after).sort(), ["disputeFlag", "disputeNotes", "reason", "requestId"]);
  }
});

test("legacy dispute has no fabricated who/time and closing preserves original notes", async () => {
  const f = fixture();
  f.payment.dispute_flag = true;
  const initial = await f.get();
  assert.deepEqual(initial.history, []);
  const closed = await f.update(command(initial.revision, "close"));
  assert.equal(closed.disputeNotes, "ملاحظة أصلية");
  assert.equal(closed.history[0].previousNotes, "ملاحظة أصلية");
});

test("strict validation rejects unknown money/date/flag fields, missing, whitespace, long reason and invalid request", () => {
  const valid = command("revision", "open");
  assert.equal(parsePaymentDisputeInput({ ...valid, reason: " سبب " }).reason, "سبب");
  for (const value of [
    undefined, null, {}, { ...valid, reason: "" }, { ...valid, reason: "   " },
    { ...valid, reason: "س".repeat(1001) }, { ...valid, requestId: "not-uuid" },
    { ...valid, revision: "" }, { ...valid, action: "pay" },
    ...["amount_ils", "amountIls", "shareKg", "paid_date", "paidDate", "disputeFlag", "dispute_notes"].map(key => ({ ...valid, [key]: 1 })),
  ]) assert.throws(() => parsePaymentDisputeInput(value), status(400));
});

test("read AND finance/admin active membership required on GET and POST; cross-coop/payment denied", async () => {
  const f = fixture();
  const initial = await f.get();
  for (const member of [
    null, { user_id: f.identity.id, name: "No read", role: "accountant", permissions: ["finance"] },
    { user_id: f.identity.id, name: "Reader", role: "receiver", permissions: ["read"] },
    { user_id: f.identity.id, name: "Forged admin", role: "receiver", permissions: ["read", "admin"] },
  ]) {
    f.setMember(member);
    await assert.rejects(f.get(), status(403));
    await assert.rejects(f.update(command(initial.revision, "open")), status(403));
  }
  f.setMember({ user_id: f.identity.id, name: "Admin", role: "admin", permissions: [] });
  assert.equal((await f.get()).paymentId, 41);
  await assert.rejects(paymentDisputeTransaction(f.c, { ...f.identity, cooperativeId: 8 }, 41), status(403));
  f.payment.cooperative_id = 8;
  await assert.rejects(f.get(), status(404));
  await assert.rejects(f.update(command(initial.revision, "open")), status(404));
  assert.equal(f.events().length, 0);
});

test("stale revisions, invalid transitions and ABA revisions rejected; tenant/payment audit remains scoped", async () => {
  const f = fixture();
  const initial = await f.get();
  // Foreign history cannot alter revisions, appear in history or satisfy replay checks.
  const foreignId = randomUUID();
  f.events().push({
    id: 90, cooperative_id: 8, actor_id: f.identity.id, actor_name: "Other tenant",
    action: "payment.dispute.open", entity_type: "payment", entity_id: "41",
    before: {}, after: { requestId: foreignId, reason: "foreign" }, created_at: new Date(),
  });
  assert.deepEqual(await f.get(), initial);
  await assert.rejects(f.update(command(initial.revision, "close")), status(409));
  const opened = await f.update({ ...command(initial.revision, "open"), requestId: foreignId });
  await assert.rejects(f.update(command(initial.revision, "close")), status(409));
  await assert.rejects(f.update(command(opened.revision, "open")), status(409));
  const closed = await f.update(command(opened.revision, "close"));
  const reopened = await f.update(command(closed.revision, "open"));
  assert.equal(reopened.disputeNotes, opened.disputeNotes);
  assert.notEqual(reopened.revision, opened.revision);
  await assert.rejects(f.update(command(opened.revision, "close")), status(409));
});

test("duplicate retry returns current resource, altered replay/other actor rejected", async () => {
  const f = fixture();
  const input = command((await f.get()).revision, "open");
  const opened = await f.update(input);
  assert.deepEqual(await f.update(input), opened);
  assert.equal(f.events().length, 1);
  const closed = await f.update(command(opened.revision, "close"));
  assert.deepEqual(await f.update(input), closed);
  for (const modified of [{ reason: "مختلف" }, { action: "close" }])
    await assert.rejects(f.update({ ...input, ...modified }), status(409));
  f.setMember({ user_id: "other-user", name: "Other", role: "admin", permissions: [] });
  await assert.rejects(paymentDisputeTransaction(f.c, { ...f.identity, id: "other-user" }, 41, input), status(409));
  assert.equal(f.events().length, 2);
});

test("audit failure rolls back dispute update and preserves resource", async () => {
  const f = fixture();
  const before = await f.get();
  const payment = structuredClone(f.payment);
  f.failAudit();
  await assert.rejects(f.update(command(before.revision, "open")), /audit unavailable/);
  assert.deepEqual(f.payment, payment);
  assert.deepEqual(await f.get(), before);
  assert.ok(f.queries.some(q => q.sql === "ROLLBACK"));
});

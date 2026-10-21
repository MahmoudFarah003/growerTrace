import { createHash } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { GetPaymentDisputeResponse, UpdatePaymentDisputeBody } from "@workspace/api-zod";
import type { PaymentDispute } from "@workspace/api-zod";
import { audit } from "./auth";
import { DomainError } from "./trace-domain";
import { effectivePermissions } from "./permissions";

export const paymentDisputeInput = UpdatePaymentDisputeBody.extend({
  reason: UpdatePaymentDisputeBody.shape.reason.trim().min(1).max(1000),
}).strict();

export function parsePaymentDisputeInput(value: unknown) {
  const parsed = paymentDisputeInput.safeParse(value);
  if (!parsed.success) throw new DomainError("أدخل سببًا واضحًا لا يزيد عن ١٠٠٠ حرف وتحقق من بيانات الطلب");
  return parsed.data;
}

type Payment = { payment_id: number; dispute_flag: boolean | null; dispute_notes: string | null };
type AuditEvent = {
  id: number | string; action: string; actor_id: string | null; actor_name: string | null;
  created_at: Date | string;
  before: { disputeFlag?: boolean; disputeNotes?: string | null } | null;
  after: { reason: string; requestId: string };
};
const openAction = "payment.dispute.open";
const closeAction = "payment.dispute.close";

async function disputeEvents(c: PoolClient, cooperativeId: number, paymentId: number): Promise<AuditEvent[]> {
  return (await c.query(`SELECT id,action,actor_id,actor_name,created_at,before,after FROM structured_audit
    WHERE cooperative_id=$1 AND entity_type='payment' AND entity_id=$2 AND action IN ($3,$4)
    ORDER BY id DESC`, [cooperativeId, String(paymentId), openAction, closeAction])).rows;
}

function resource(payment: Payment, events: AuditEvent[]): PaymentDispute {
  const disputeFlag = payment.dispute_flag === true;
  const disputeNotes = payment.dispute_notes ?? null;
  return GetPaymentDisputeResponse.parse({
    paymentId: payment.payment_id, disputeFlag, disputeNotes,
    revision: createHash("sha256").update(JSON.stringify([disputeFlag, disputeNotes, events[0] ? String(events[0].id) : null])).digest("hex"),
    history: events.map(event => ({
      id: String(event.id), action: event.action === openAction ? "open" : "close",
      actorName: event.actor_name, createdAt: event.created_at instanceof Date ? event.created_at.toISOString() : new Date(event.created_at).toISOString(),
      reason: event.after.reason, previousNotes: event.before?.disputeNotes ?? null,
    })),
  });
}

/** Owns the transaction. Shared cooperative lock also serializes membership changes.
 * No write runs for GET; audit and dispute fields are the only writes for POST. */
export async function paymentDisputeTransaction(
  c: PoolClient, identity: { id: string; cooperativeId: number }, paymentId: number,
  command?: unknown,
): Promise<PaymentDispute> {
  if (!Number.isSafeInteger(paymentId) || paymentId < 1) throw new DomainError("رقم الدفعة غير صالح");
  const input = command === undefined ? undefined : parsePaymentDisputeInput(command);
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE", [identity.cooperativeId]);
    const member = (await c.query(`SELECT user_id,name,role,permissions FROM cooperative_memberships
      WHERE user_id=$1 AND cooperative_id=$2 AND active=true`, [identity.id, identity.cooperativeId])).rows[0];
    const permissions = member ? effectivePermissions(member.role, member.permissions) : [];
    if (!permissions.includes("read") || (!permissions.includes("finance") && !permissions.includes("admin")))
      throw new DomainError("لا تملك صلاحية إدارة اعتراضات الدفعات", 403);
    const payment: Payment | undefined = (await c.query(`SELECT payment_id,dispute_flag,dispute_notes FROM payments
      WHERE cooperative_id=$1 AND payment_id=$2 FOR UPDATE`, [identity.cooperativeId, paymentId])).rows[0];
    if (!payment) throw new DomainError("الدفعة غير موجودة", 404);
    let events = await disputeEvents(c, identity.cooperativeId, paymentId);
    let current = resource(payment, events);
    if (input) {
      // A legitimate retry can outlive later transitions: return the current resource,
      // never apply the original command again or ignore altered replay payloads.
      const replay = events.find(event => event.after.requestId === input.requestId);
      if (replay) {
        if (replay.actor_id !== member.user_id || replay.action !== `payment.dispute.${input.action}` || replay.after.reason !== input.reason)
          throw new DomainError("استُخدم رقم الطلب لعملية مختلفة؛ حدّث الصفحة وأعد المحاولة", 409);
      } else {
        if (input.revision !== current.revision) throw new DomainError("تغيّر الاعتراض منذ فتح النافذة؛ حدّث الصفحة وراجع السجل", 409);
        if ((input.action === "open") === current.disputeFlag)
          throw new DomainError("حالة الاعتراض لا تسمح بهذه العملية؛ حدّث الصفحة", 409);
        const nextFlag = input.action === "open";
        const nextNotes = nextFlag ? input.reason : current.disputeNotes;
        if (nextFlag) {
          await c.query("UPDATE payments SET dispute_flag=true,dispute_notes=$3 WHERE cooperative_id=$1 AND payment_id=$2",
            [identity.cooperativeId, paymentId, nextNotes]);
        } else {
          await c.query("UPDATE payments SET dispute_flag=false WHERE cooperative_id=$1 AND payment_id=$2",
            [identity.cooperativeId, paymentId]);
        }
        await audit(c, { id: member.user_id, name: member.name, cooperativeId: identity.cooperativeId },
          `payment.dispute.${input.action}`, "payment", String(paymentId),
          { disputeFlag: current.disputeFlag, disputeNotes: current.disputeNotes },
          { disputeFlag: nextFlag, disputeNotes: nextNotes, reason: input.reason, requestId: input.requestId });
        events = await disputeEvents(c, identity.cooperativeId, paymentId);
        current = resource({ ...payment, dispute_flag: nextFlag, dispute_notes: nextNotes }, events);
      }
    }
    await c.query("COMMIT");
    return current;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  }
}

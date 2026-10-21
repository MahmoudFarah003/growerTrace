import { useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { executeTraceCommand, getTraceState, getGetTraceStateQueryKey, getGetOfficialPaymentsReportQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { can } from "@/lib/trace";
import { DELIVERY_VALUE_NOTE, deliveryValueText, normalizeDeliveryValue, parseDeliveryValue } from "@/lib/delivery-value";
import { Btn, inputCls } from "./trace-ui";

/** Edits only the explicitly entered delivery value, never a seasonal payment. */
export function DeliveryValueEditor({ deliveryId, value }: { deliveryId: string; value: number | null | undefined }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [expected, setExpected] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const permitted = can(user, "finance") || can(user, "deliveries.edit");

  function begin() {
    setDraft(value == null ? "" : String(value));
    setExpected(value ?? null);
    setReason(""); setError(""); setSuccess(false); setOpen(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    const parsed = parseDeliveryValue(draft);
    if (!parsed.valid) { setError(parsed.error); return; }
    if (!reason.trim()) { setError("اكتب سبب إدخال القيمة أو تعديلها لتوثيقه في سجل التدقيق."); return; }
    busy.current = true; setPending(true); setError("");
    try {
      const current = await getTraceState();
      await executeTraceCommand({
        action: "setDeliveryValue", requestId: crypto.randomUUID(), version: current.version,
        payload: { deliveryId, deliveryValueIls: parsed.value, expectedValue: expected, reason: reason.trim() },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetTraceStateQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetOfficialPaymentsReportQueryKey() }),
      ]);
      setOpen(false); setSuccess(true);
    } catch (err) {
      const data = (err as { data?: { error?: string } }).data;
      setError(data?.error ?? "تعذّر تأكيد حفظ القيمة. حدّث السجل للتحقق قبل إعادة المحاولة.");
      void qc.invalidateQueries({ queryKey: getGetTraceStateQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetOfficialPaymentsReportQueryKey() });
    } finally { busy.current = false; setPending(false); }
  }

  return <div>
    <span className="num whitespace-nowrap" data-testid={`delivery-value-${deliveryId}`}>{deliveryValueText(value)}</span>
    {permitted && <div className="no-print mt-2">
      {!open ? <Btn variant="ghost" onClick={begin} data-testid={`edit-delivery-value-${deliveryId}`}>
        {value == null ? "إضافة قيمة" : "تعديل القيمة"}
      </Btn> : <form onSubmit={save} className="min-w-52 space-y-2 rounded-lg border bg-card p-3">
        <label htmlFor={`manual-value-${deliveryId}`} className="block text-sm font-medium">قيمة هذا التسليم (شيكل) — اختياري</label>
        <input id={`manual-value-${deliveryId}`} inputMode="decimal" dir="ltr" maxLength={24}
          className={inputCls} value={draft} disabled={pending}
          onChange={e => setDraft(normalizeDeliveryValue(e.target.value))} data-testid={`input-delivery-value-${deliveryId}`} />
        <p className="text-xs text-muted-foreground">{DELIVERY_VALUE_NOTE} تركها فارغة يمسح القيمة المدخلة فقط، ولا يعني صفرًا.</p>
        <label htmlFor={`value-reason-${deliveryId}`} className="block text-sm font-medium">سبب الإدخال أو التعديل</label>
        <textarea id={`value-reason-${deliveryId}`} required maxLength={500} rows={2} disabled={pending}
          className={inputCls + " h-auto"} value={reason} onChange={e => setReason(e.target.value)} data-testid={`input-value-reason-${deliveryId}`} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Btn type="submit" disabled={pending} data-testid={`save-delivery-value-${deliveryId}`}>{pending ? "جارٍ الحفظ…" : "حفظ القيمة"}</Btn>
          <Btn variant="ghost" disabled={pending} onClick={() => setOpen(false)}>إلغاء</Btn>
        </div>
      </form>}
      {success && <p role="status" className="mt-2 text-xs text-primary">تم حفظ قيمة التسليم وتوثيقها. لم تتغير مستحقات الموسم.</p>}
    </div>}
  </div>;
}

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateCoopCost, useUpdateCoopCost,
  getGetProfitabilityReportQueryKey, getGetAccountAuditQueryKey,
  type CoopCost, type ProfitabilityShipment,
} from "@workspace/api-client-react";
import { Btn, inputCls } from "@/components/trace-ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parseMoney } from "@/lib/profitability-format";
import { mutationError, useRequestId } from "./use-request-id";

type Errs = Partial<Record<"description" | "amount" | "date" | "reason" | "form", string>>;
const big = inputCls + " h-12 text-base";

export function CostDialog({ cost, shipments, open, onClose }: { cost: CoopCost | null; shipments: ProfitabilityShipment[]; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const create = useCreateCoopCost();
  const update = useUpdateCoopCost();
  const rid = useRequestId();
  const busy = useRef(false);
  const [shipmentId, setShipmentId] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [errs, setErrs] = useState<Errs>({});
  const [stale, setStale] = useState(false);
  const openedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!open) { openedFor.current = null; return; }
    const key = cost ? `c${cost.costId}` : "new";
    if (openedFor.current === key) return;
    openedFor.current = key;
    setShipmentId(cost?.shipmentId != null ? String(cost.shipmentId) : "");
    setDescription(cost?.description ?? ""); setAmount(cost?.amountIls ?? "");
    setDate(cost?.costDate?.slice(0, 10) ?? ""); setNotes(cost?.notes ?? ""); setReason("");
    setErrs({}); setStale(false); rid.reset();
  }, [open, cost, rid]);

  const pending = create.isPending || update.isPending;

  async function submit() {
    if (busy.current) return;
    const pa = parseMoney(amount);
    const e: Errs = {};
    if (!description.trim()) e.description = "الوصف مطلوب.";
    if (!pa.ok) e.amount = pa.error;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) e.date = "التاريخ مطلوب.";
    if (cost && !reason.trim()) e.reason = "سبب التعديل مطلوب.";
    setErrs(e);
    if (Object.keys(e).length || !pa.ok) return;
    busy.current = true;
    const base = { shipmentId: shipmentId ? Number(shipmentId) : null, description: description.trim(), amountIls: pa.value, costDate: date, notes: notes.trim() || null };
    try {
      if (cost) {
        const payload = { ...base, reason: reason.trim(), revision: cost.revision };
        await update.mutateAsync({ id: cost.costId, data: { ...payload, requestId: rid.forPayload({ id: cost.costId, ...payload }) } });
      } else {
        await create.mutateAsync({ data: { ...base, requestId: rid.forPayload(base) } });
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetProfitabilityReportQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetAccountAuditQueryKey() }),
      ]);
      onClose();
    } catch (err) {
      const m = mutationError(err, "تعذّر حفظ التكلفة. لم تُفقد مدخلاتك؛ أعد المحاولة.");
      setStale(m.stale); setErrs({ form: m.message });
    } finally { busy.current = false; }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy.current) onClose(); }}>
      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto" data-testid="dialog-cost">
        <DialogHeader>
          <DialogTitle>{cost ? <>تعديل تكلفة <span className="num">#{cost.costId}</span></> : "إضافة تكلفة"}</DialogTitle>
          <DialogDescription>المبلغ بالشيكل. يُحفظ اسم المُدخل والوقت{cost ? " وسبب التعديل" : ""} في سجل التدقيق.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
          <div className="space-y-1.5">
            <label htmlFor="cost-desc" className="block text-sm font-medium">الوصف <span className="text-destructive">(مطلوب)</span></label>
            <input id="cost-desc" maxLength={500} className={big} value={description} disabled={pending} aria-invalid={!!errs.description}
              onChange={(e) => setDescription(e.target.value)} data-testid="input-cost-description" />
            {errs.description && <p role="alert" className="text-sm text-destructive">{errs.description}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="cost-amount" className="block text-sm font-medium">المبلغ (شيكل) <span className="text-destructive">(مطلوب)</span></label>
              <input id="cost-amount" inputMode="decimal" dir="ltr" className={big} value={amount} disabled={pending} aria-invalid={!!errs.amount}
                onChange={(e) => setAmount(e.target.value)} data-testid="input-cost-amount" />
              {errs.amount && <p role="alert" className="text-sm text-destructive">{errs.amount}</p>}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cost-date" className="block text-sm font-medium">التاريخ <span className="text-destructive">(مطلوب)</span></label>
              <input id="cost-date" type="date" dir="ltr" className={big} value={date} disabled={pending} aria-invalid={!!errs.date}
                onChange={(e) => setDate(e.target.value)} data-testid="input-cost-date" />
              {errs.date && <p role="alert" className="text-sm text-destructive">{errs.date}</p>}
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cost-shipment" className="block text-sm font-medium">مرتبطة بشحنة (اختياري)</label>
            <select id="cost-shipment" className={big} value={shipmentId} disabled={pending} onChange={(e) => setShipmentId(e.target.value)} data-testid="select-cost-shipment">
              <option value="">تكلفة عامة (غير مرتبطة بشحنة)</option>
              {shipments.map((s) => <option key={s.shipmentId} value={s.shipmentId}>شحنة #{s.shipmentId}{s.shipDate ? ` · ${s.shipDate}` : ""}{s.destinationCountry ? ` · ${s.destinationCountry}` : ""}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cost-notes" className="block text-sm font-medium">ملاحظات (اختياري)</label>
            <textarea id="cost-notes" rows={2} maxLength={1000} className={inputCls + " h-auto py-2 text-base"} value={notes} disabled={pending}
              onChange={(e) => setNotes(e.target.value)} data-testid="input-cost-notes" />
          </div>
          {cost && <div className="space-y-1.5">
            <label htmlFor="cost-reason" className="block text-sm font-medium">سبب التعديل <span className="text-destructive">(مطلوب)</span></label>
            <textarea id="cost-reason" rows={2} maxLength={1000} className={inputCls + " h-auto py-2 text-base"} value={reason} disabled={pending}
              aria-invalid={!!errs.reason} onChange={(e) => setReason(e.target.value)} data-testid="input-cost-reason" />
            {errs.reason && <p role="alert" className="text-sm text-destructive">{errs.reason}</p>}
          </div>}
          {errs.form && <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="cost-error">
            {errs.form}
            {stale && <Btn type="button" variant="ghost" className="mt-2 min-h-11 w-full" onClick={() => void qc.invalidateQueries({ queryKey: getGetProfitabilityReportQueryKey() }).then(onClose)} data-testid="button-cost-reload">إعادة تحميل البيانات</Btn>}
          </div>}
          <div className="flex flex-wrap gap-2">
            <Btn type="submit" disabled={pending} className="min-h-12 flex-1 text-base" data-testid="button-save-cost">{pending ? "جارٍ الحفظ…" : "حفظ التكلفة"}</Btn>
            <Btn type="button" variant="ghost" disabled={pending} className="min-h-12" onClick={onClose}>إلغاء</Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

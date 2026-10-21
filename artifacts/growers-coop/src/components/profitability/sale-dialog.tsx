import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateShipmentSale, useUpdateShipmentSale,
  getGetProfitabilityReportQueryKey, getGetAccountAuditQueryKey,
  type ProfitabilityShipment,
} from "@workspace/api-client-react";
import { Btn, inputCls } from "@/components/trace-ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CURRENCIES, convertToIls, fmtMoney, groupDecimal, parseMoney, parseRate, type Currency } from "@/lib/profitability-format";
import { mutationError, useRequestId } from "./use-request-id";

type Errs = Partial<Record<"amount" | "currency" | "rate" | "reason" | "form", string>>;
const big = inputCls + " h-12 text-base";

export function SaleDialog({ shipment, open, onClose }: { shipment: ProfitabilityShipment | null; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const create = useCreateShipmentSale();
  const update = useUpdateShipmentSale();
  const rid = useRequestId();
  const busy = useRef(false);
  const sale = shipment?.sale ?? null;
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency | "">("");
  const [rate, setRate] = useState("");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [errs, setErrs] = useState<Errs>({});
  const [stale, setStale] = useState(false);
  const openedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !shipment) { openedFor.current = null; return; }
    const key = `${shipment.shipmentId}:${sale?.saleId ?? "new"}`;
    if (openedFor.current === key) return;
    openedFor.current = key;
    setAmount(sale?.saleAmount ?? ""); setCurrency((sale?.currency as Currency) ?? "");
    setRate(sale?.exchangeRateToIls ?? ""); setNotes(sale?.notes ?? ""); setReason("");
    setErrs({}); setStale(false); rid.reset();
  }, [open, shipment, sale, rid]);

  const pending = create.isPending || update.isPending;
  const isIls = currency === "ILS";
  const effRate = isIls ? "1" : rate;
  const pa = parseMoney(amount), pr = parseRate(effRate);
  const preview = pa.ok && pr.ok && currency ? convertToIls(pa.value, pr.value) : null;

  async function submit() {
    if (busy.current || !shipment) return;
    const e: Errs = {};
    if (!pa.ok) e.amount = pa.error;
    if (!currency) e.currency = "اختر العملة.";
    if (!pr.ok) e.rate = pr.error;
    if (sale && !reason.trim()) e.reason = "سبب التعديل مطلوب.";
    setErrs(e);
    if (Object.keys(e).length || !pa.ok || !pr.ok || !currency) return;
    busy.current = true;
    const base = { saleAmount: pa.value, currency, exchangeRateToIls: pr.value, notes: notes.trim() || null };
    try {
      if (sale) {
        const payload = { ...base, reason: reason.trim(), revision: sale.revision };
        await update.mutateAsync({ id: sale.saleId, data: { ...payload, requestId: rid.forPayload({ id: sale.saleId, ...payload }) } });
      } else {
        const payload = { shipmentId: shipment.shipmentId, ...base };
        await create.mutateAsync({ data: { ...payload, requestId: rid.forPayload(payload) } });
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetProfitabilityReportQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetAccountAuditQueryKey() }),
      ]);
      onClose();
    } catch (err) {
      const m = mutationError(err, "تعذّر حفظ سعر البيع. لم تُفقد مدخلاتك؛ أعد المحاولة.");
      setStale(m.stale); setErrs({ form: m.message });
    } finally { busy.current = false; }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy.current) onClose(); }}>
      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto" data-testid="dialog-sale">
        <DialogHeader>
          <DialogTitle>{sale ? "تعديل سعر البيع" : "أدخل سعر البيع"} · شحنة <span className="num">#{shipment?.shipmentId}</span></DialogTitle>
          <DialogDescription>سعر بيع واحد لكل شحنة. يُحفظ اسم المُدخل والوقت{sale ? " وسبب التعديل" : ""} في سجل التدقيق.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="sale-amount" className="block text-sm font-medium">مبلغ البيع الأصلي <span className="text-destructive">(مطلوب)</span></label>
              <input id="sale-amount" inputMode="decimal" dir="ltr" className={big} value={amount} disabled={pending}
                aria-invalid={!!errs.amount} aria-describedby={errs.amount ? "sale-amount-err" : undefined}
                onChange={(e) => { setAmount(e.target.value); setErrs(old => ({ ...old, amount: undefined })); }} data-testid="input-sale-amount" />
              {errs.amount && <p id="sale-amount-err" role="alert" className="text-sm text-destructive">{errs.amount}</p>}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sale-currency" className="block text-sm font-medium">العملة <span className="text-destructive">(مطلوب)</span></label>
              <select id="sale-currency" dir="ltr" className={big} value={currency} disabled={pending} aria-invalid={!!errs.currency}
                onChange={(e) => {
                  const next = e.target.value as Currency | "";
                  if (next !== currency) setRate("");
                  setCurrency(next);
                  setErrs(old => ({ ...old, currency: undefined, rate: undefined }));
                }} data-testid="select-sale-currency">
                <option value="">اختر العملة</option>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {errs.currency && <p role="alert" className="text-sm text-destructive">{errs.currency}</p>}
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sale-rate" className="block text-sm font-medium">سعر الصرف إلى الشيكل (يدوي) <span className="text-destructive">(مطلوب)</span></label>
            <input id="sale-rate" inputMode="decimal" dir="ltr" className={big} value={effRate} disabled={pending || isIls} readOnly={isIls}
              aria-invalid={!!errs.rate} onChange={(e) => { setRate(e.target.value); setErrs(old => ({ ...old, rate: undefined })); }} data-testid="input-sale-rate" />
            {isIls ? <p className="text-sm text-muted-foreground" data-testid="text-ils-rate-fixed">العملة شيكل، فسعر الصرف ثابت عند ١ لأنها نفس عملة التقرير.</p>
              : <p className="text-sm text-muted-foreground">أدخل السعر المعتمد يدوياً (قيمة موجبة، حتى ٨ خانات عشرية). لا يُجلب أي سعر تلقائياً.</p>}
            {errs.rate && <p role="alert" className="text-sm text-destructive">{errs.rate}</p>}
          </div>
          <div className="rounded-xl bg-muted/60 p-3 text-base" data-testid="sale-preview" aria-live="polite">
            {preview ? <>
              <span className="num font-semibold" dir="ltr">{groupDecimal(pa.ok ? pa.value : "")} {currency}</span>
              <span className="text-muted-foreground"> × </span><span className="num" dir="ltr">{pr.ok ? pr.value : ""}</span>
              <span className="text-muted-foreground"> = </span><span className="num font-bold" dir="ltr">{fmtMoney(preview)} ₪</span>
              <p className="mt-1 text-xs text-muted-foreground">معاينة؛ القيمة المعتمدة يحسبها الخادم بنفس التقريب.</p>
            </> : <span className="text-muted-foreground">تظهر القيمة بالشيكل بعد إدخال المبلغ والعملة وسعر الصرف.</span>}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sale-notes" className="block text-sm font-medium">ملاحظات (اختياري)</label>
            <textarea id="sale-notes" rows={2} maxLength={1000} className={inputCls + " h-auto py-2 text-base"} value={notes} disabled={pending}
              onChange={(e) => setNotes(e.target.value)} data-testid="input-sale-notes" />
          </div>
          {sale && <div className="space-y-1.5">
            <label htmlFor="sale-reason" className="block text-sm font-medium">سبب التعديل <span className="text-destructive">(مطلوب)</span></label>
            <textarea id="sale-reason" rows={2} maxLength={1000} className={inputCls + " h-auto py-2 text-base"} value={reason} disabled={pending}
              aria-invalid={!!errs.reason} onChange={(e) => { setReason(e.target.value); setErrs(old => ({ ...old, reason: undefined })); }} data-testid="input-sale-reason" />
            {errs.reason && <p role="alert" className="text-sm text-destructive">{errs.reason}</p>}
          </div>}
          {errs.form && <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="sale-error">
            {errs.form}
            {stale && <Btn type="button" variant="ghost" className="mt-2 min-h-11 w-full" onClick={() => void qc.invalidateQueries({ queryKey: getGetProfitabilityReportQueryKey() }).then(onClose)} data-testid="button-sale-reload">إعادة تحميل البيانات</Btn>}
          </div>}
          <div className="flex flex-wrap gap-2">
            <Btn type="submit" disabled={pending} className="min-h-12 flex-1 text-base" data-testid="button-save-sale">{pending ? "جارٍ الحفظ…" : "حفظ سعر البيع"}</Btn>
            <Btn type="button" variant="ghost" disabled={pending} className="min-h-12" onClick={onClose}>إلغاء</Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

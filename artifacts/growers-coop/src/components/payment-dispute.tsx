import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetPaymentDispute, useUpdatePaymentDispute, getGetPaymentDisputeQueryKey,
  getGetOfficialPaymentsReportQueryKey, getGetCooperativeDashboardQueryKey,
  getGetTraceStateQueryKey, getGetAccountAuditQueryKey,
} from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { can, dt } from "@/lib/trace";
import { Btn, inputCls } from "./trace-ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

export function PaymentDisputePanel({ paymentId }: { paymentId: number }) {
  const { user } = useAuth();
  const allowed = can(user, "finance", "admin");
  const qc = useQueryClient();
  const q = useGetPaymentDispute(paymentId, {
    query: { queryKey: getGetPaymentDisputeQueryKey(paymentId), refetchInterval: 30000 },
  });
  const mutation = useUpdatePaymentDispute();
  const busy = useRef(false);
  const [action, setAction] = useState<"open" | "close" | null>(null);
  const [revision, setRevision] = useState("");
  const [reason, setReason] = useState("");
  const [requestId, setRequestId] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const title = action === "close" ? "إغلاق الاعتراض" : "تسجيل اعتراض";
  const reasonLabel = action === "close" ? "سبب الإغلاق ونتيجة المراجعة" : "سبب الاعتراض";

  function begin() {
    if (!q.data) return;
    setAction(q.data.disputeFlag ? "close" : "open");
    setRevision(q.data.revision);
    setReason(""); setError(""); setSuccess(""); setConfirm(false); setRequestId(crypto.randomUUID());
  }

  async function save() {
    if (!action || busy.current || !confirm) return;
    if (!reason.trim()) { setError("السبب مطلوب."); setConfirm(false); return; }
    busy.current = true; setError("");
    try {
      const data = await mutation.mutateAsync({
        id: paymentId, data: { action, reason: reason.trim(), revision, requestId },
      });
      qc.setQueryData(getGetPaymentDisputeQueryKey(paymentId), data);
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetPaymentDisputeQueryKey(paymentId) }),
        qc.invalidateQueries({ queryKey: getGetOfficialPaymentsReportQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetCooperativeDashboardQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetTraceStateQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetAccountAuditQueryKey() }),
      ]);
      setSuccess(action === "close" ? "تم إغلاق الاعتراض وتوثيق السبب. لم يتغير المبلغ أو تاريخ السداد." : "تم تسجيل الاعتراض وتوثيقه. لم يتغير المبلغ أو تاريخ السداد.");
      setAction(null);
    } catch (err) {
      setError((err as { data?: { error?: string } }).data?.error ?? "تعذّر تأكيد حفظ الاعتراض. أعد المحاولة أو حدّث السجل للتحقق.");
      void qc.invalidateQueries({ queryKey: getGetPaymentDisputeQueryKey(paymentId) });
      void qc.invalidateQueries({ queryKey: getGetOfficialPaymentsReportQueryKey() });
    } finally { busy.current = false; }
  }

  if (q.isLoading) return <p className="text-sm text-muted-foreground" role="status">جارٍ تحميل سجل الاعتراضات…</p>;
  if (q.isError || !q.data) return <div className="rounded-lg border p-3" role="alert">
    <p className="text-sm text-destructive">تعذّر تحميل سجل الاعتراضات. لا يمكن تعديل الحالة قبل تحميله.</p>
    <Btn variant="ghost" className="no-print mt-2" onClick={() => void q.refetch()}>إعادة المحاولة</Btn>
  </div>;
  const record = q.data;

  return <section id="payment-dispute" className="space-y-3 rounded-xl border p-4" data-testid="payment-dispute-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-display text-lg">اعتراض الدفعة</h2>
        <p className={record.disputeFlag ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"} data-testid="dispute-current-status">
          {record.disputeFlag ? "متنازع عليها — اعتراض مفتوح" : "لا يوجد اعتراض مفتوح"}
        </p>
      </div>
      {allowed && <Btn onClick={begin} className="no-print min-h-12" data-testid={record.disputeFlag ? "button-close-dispute" : "button-open-dispute"}>
        {record.disputeFlag ? "إغلاق الاعتراض" : "تسجيل اعتراض"}
      </Btn>}
    </div>
    {record.disputeNotes && <div className={`rounded-lg p-3 text-sm ${record.disputeFlag ? "bg-destructive/[0.07] text-destructive" : "bg-muted"}`}>
      <b>{record.disputeFlag ? "سبب الاعتراض: " : "آخر سبب اعتراض مسجّل: "}</b><span className="whitespace-pre-wrap">{record.disputeNotes}</span>
    </div>}
    <p className="text-xs text-muted-foreground">تسجيل الاعتراض أو إغلاقه لا يغيّر المبلغ أو الحصة الرسمية. إغلاق الاعتراض لا يعني تسديد الدفعة؛ حالة السداد تعتمد على تاريخ الدفع المسجّل.</p>
    {success && <p className="no-print rounded bg-primary/10 p-2 text-sm text-primary" role="status">{success}</p>}

    <div className="border-t pt-3">
      <h3 className="font-medium">سجل الاعتراضات</h3>
      {record.history.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">
        {record.disputeFlag ? "هذا الاعتراض موجود في البيانات السابقة؛ اسم من سجّله ووقته غير موثّقين في سجل التدقيق." : "لا توجد عمليات تسجيل أو إغلاق موثّقة بعد."}
      </p> : <ol className="mt-3 space-y-3">
        {record.history.map(event => <li key={event.id} className="rounded-lg bg-muted/50 p-3 text-sm" data-testid={`dispute-event-${event.id}`}>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <b>{event.action === "close" ? "إغلاق الاعتراض" : "تسجيل اعتراض"}</b>
            <span>{event.actorName ?? "الموظف غير موثّق"}</span>
            <time className="num text-xs text-muted-foreground" dateTime={event.createdAt}>{dt(event.createdAt)}</time>
          </div>
          <p className="mt-1 whitespace-pre-wrap">{event.reason}</p>
          {event.action === "close" && event.previousNotes && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">سبب الاعتراض عند الإغلاق: {event.previousNotes}</p>}
        </li>)}
      </ol>}
    </div>

    <Dialog open={action !== null} onOpenChange={open => { if (!open && !busy.current) setAction(null); }}>
      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{confirm ? `تأكيد ${title}` : title}</DialogTitle>
          <DialogDescription>سيُحفظ السبب واسم الموظف والوقت في سجل التدقيق، دون تغيير المبلغ أو تاريخ الدفع.</DialogDescription>
        </DialogHeader>
        {!confirm ? <form onSubmit={e => {
          e.preventDefault();
          if (!reason.trim()) { setError("يرجى كتابة السبب قبل المتابعة."); return; }
          setError(""); setConfirm(true);
        }} className="space-y-3">
          <label htmlFor="dispute-reason" className="block text-sm font-medium">{reasonLabel} <span className="text-destructive">(مطلوب)</span></label>
          <textarea id="dispute-reason" required maxLength={1000} rows={4} autoFocus
            className={inputCls + " h-auto py-2"} value={reason} data-testid="input-dispute-reason"
            onChange={e => { setReason(e.target.value); setRequestId(crypto.randomUUID()); }} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Btn type="submit" className="min-h-12" data-testid="button-review-dispute">مراجعة وتأكيد</Btn>
            <Btn variant="ghost" onClick={() => setAction(null)}>إلغاء</Btn>
          </div>
        </form> : <div className="space-y-3">
          <p className="font-medium">{reasonLabel}</p>
          <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm" data-testid="dispute-confirm-reason">{reason.trim()}</p>
          <p className="text-sm">{action === "close" ? "سيُغلق الاعتراض مع الاحتفاظ بتاريخه. ستظهر حالة الدفعة حسب تاريخ السداد المسجّل." : "ستظهر الدفعة بحالة «متنازع عليها» حتى إغلاق الاعتراض."}</p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Btn disabled={mutation.isPending} className="min-h-12" onClick={() => void save()} data-testid="button-confirm-dispute">{mutation.isPending ? "جارٍ الحفظ…" : `تأكيد ${title}`}</Btn>
            <Btn variant="ghost" disabled={mutation.isPending} onClick={() => { setConfirm(false); setError(""); }}>تعديل السبب</Btn>
            <Btn variant="ghost" disabled={mutation.isPending} onClick={() => setAction(null)}>إلغاء</Btn>
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  </section>;
}

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useExecuteTraceCommand, getGetTraceStateQueryKey } from "@workspace/api-client-react";
import type { TraceState, TraceCommandAction, Delivery, StaffRole } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

export const roleLabel: Record<string, string> = {
  admin: "مدير", receiver: "استلام", evaluator: "تقييم", accountant: "محاسبة", shipping: "شحن", pending: "بانتظار الصلاحية",
};
export const statusLabel: Record<string, string> = {
  received: "مُستلمة", evaluated: "مُقيّمة", approved: "معتمدة", preparing: "قيد التجهيز", shipped: "مشحونة", delivered: "مُسلّمة",
};
export const actionLabel: Record<string, string> = {
  addGrower: "إضافة مزارع", addDelivery: "استلام توريد", evaluate: "تقييم", approveDelivery: "اعتماد توريد", addPrice: "اعتماد سعر",
  addPayment: "تسجيل دفعة", createShipment: "إنشاء شحنة", updateShipment: "تحديث شحنة", setStaff: "تعيين صلاحية",
};

export const today = () => new Date().toISOString().slice(0, 10);
export const kg = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 3 })} كغ`;
export const money = (n: number, c: string) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`;
export const dt = (s: string) => s.replace("T", " ").slice(0, 16);
export const decimals = (v: string, max: number) => { const p = v.split("."); return !p[1] || p[1].length <= max; };
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
export const isCurrency = (v: string) => /^[A-Z]{3}$/.test(v);

export function can(role: StaffRole | string, area: "receive" | "evaluate" | "pay" | "ship" | "admin") {
  if (role === "admin") return true;
  return ({ receive: "receiver", evaluate: "evaluator", pay: "accountant", ship: "shipping", admin: "-" } as Record<string, string>)[area] === role;
}

export const accepted = (d: Delivery) => d.evaluations.length ? d.evaluations[d.evaluations.length - 1].acceptedWeight : 0;
export const lastGrade = (d: Delivery) => d.evaluations.length ? d.evaluations[d.evaluations.length - 1].grade : "";

export function allocated(s: TraceState, deliveryId: string) {
  let t = 0;
  for (const sh of s.shipments) for (const l of sh.lines) if (l.deliveryId === deliveryId) t += l.weight;
  return t;
}
export const remaining = (s: TraceState, d: Delivery) => Math.max(0, Math.round((accepted(d) - allocated(s, d.id)) * 1000) / 1000);

/** per-currency ledger for a grower */
export function ledger(s: TraceState, growerId: string) {
  const m: Record<string, { due: number; paid: number }> = {};
  for (const d of s.deliveries) if (d.growerId === growerId && d.status === "approved" && d.currency && d.amount != null) {
    m[d.currency] ??= { due: 0, paid: 0 }; m[d.currency].due += d.amount;
  }
  for (const p of s.payments) if (p.growerId === growerId) { m[p.currency] ??= { due: 0, paid: 0 }; m[p.currency].paid += p.amount; }
  return Object.entries(m).map(([currency, v]) => ({ currency, due: round2(v.due), paid: round2(v.paid), balance: round2(v.due - v.paid) }));
}
export const round2 = (n: number) => Math.round(n * 100) / 100;

type Ctx = { state: TraceState; refetch: () => void; run: (action: TraceCommandAction, payload: Record<string, unknown>) => Promise<boolean>; pending: boolean };
const C = createContext(null as unknown as Ctx);
export const useTrace = () => useContext(C);

export function TraceProvider({ state, refetch, children }: { state: TraceState; refetch: () => void; children: ReactNode }) {
  const qc = useQueryClient();
  const exec = useExecuteTraceCommand();
  const mut = useRef(exec.mutateAsync); mut.current = exec.mutateAsync;
  const ver = useRef(state.version); ver.current = state.version;
  const { toast } = useToast();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const retryRequest = useRef<{ key: string; id: string } | null>(null);
  const run = useCallback(async (action: TraceCommandAction, payload: Record<string, unknown>) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    const key = JSON.stringify([action, payload]);
    const requestId = retryRequest.current?.key === key ? retryRequest.current.id : crypto.randomUUID();
    retryRequest.current = { key, id: requestId };
    setPending(true);
    try {
      const updated = await mut.current({ data: { action, payload, requestId, version: ver.current } });
      ver.current = updated.version;
      qc.setQueryData(getGetTraceStateQueryKey(), updated);
      retryRequest.current = null;
      await qc.invalidateQueries({ queryKey: getGetTraceStateQueryKey() });
      toast({ title: "تم الحفظ", description: actionLabel[action] });
      return true;
    } catch (e) {
      const err = e as { status?: number; message?: string; data?: { error?: string; message?: string } };
      if (err.status && err.status < 500) retryRequest.current = null;
      const msg = err.data?.error || err.data?.message || err.message || "تعذر تنفيذ العملية";
      if (err.status === 409) {
        toast({ variant: "destructive", title: "تغيّرت البيانات أثناء عملك", description: "حدّثنا السجلات — راجع النموذج ثم أعد الإرسال. لم نمسح ما أدخلته." });
      } else toast({ variant: "destructive", title: "لم تُحفظ العملية", description: msg });
      await qc.invalidateQueries({ queryKey: getGetTraceStateQueryKey() });
      return false;
    } finally { setPending(false); inFlight.current = false; }
  }, [qc, toast]);
  return <C.Provider value={{ state, refetch, run, pending }}>{children}</C.Provider>;
}

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useExecuteTraceCommand, getGetTraceStateQueryKey, getGetCooperativeDashboardQueryKey, getGetOfficialPaymentsReportQueryKey } from "@workspace/api-client-react";
import type { TraceState, TraceCommandAction, Delivery, Payment, Shipment, ShipmentLine, Grower } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import type { Perm } from "./account-permissions";
export { PERMISSIONS, rolePreset, type Perm } from "./account-permissions";

export const roleLabel: Record<string, string> = {
  admin: "مدير", receiver: "استلام", evaluator: "تقييم", accountant: "محاسبة", shipping: "شحن", pending: "بانتظار الصلاحية",
};
// Retain legacy components for reference, but never mount their money calculations.
export const LEGACY_TARIFF_ENABLED = false;
export const statusLabel: Record<string, string> = {
  received: "مُستلمة", evaluated: "مُقيّمة", approved: "معتمدة", preparing: "قيد التجهيز", shipped: "مشحونة", delivered: "مُسلّمة",
};
export const actionLabel: Record<string, string> = {
  setDeliveryValue: "تسجيل أو تعديل قيمة التسليم",
  addGrower: "إضافة مزارع", addDelivery: "استلام توريد", evaluate: "تقييم درجة الجودة", approveDelivery: "اعتماد توريد", addPrice: "اعتماد سعر",
  addPayment: "تسجيل دفعة", createShipment: "إنشاء شحنة", addBuyer: "إضافة مشترٍ", updateShipment: "تحديث شحنة", setStaff: "تعيين صلاحية", editGrower: "تعديل مزارع", editDelivery: "تعديل توريد",
};

export const today = () => new Date().toISOString().slice(0, 10);
export const kg = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 3 })} كغ`;
export const money = (n: number, c: string) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`;
export { displayDateTime as dt } from "./display-date";
export const decimals = (v: string, max: number) => { const p = v.split("."); return !p[1] || p[1].length <= max; };
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
export const isCurrency = (v: string) => /^[A-Z]{3}$/.test(v);

export const permLabel: Record<Perm, string> = {
  read: "قراءة السجلات", "farmers.create": "تسجيل مزارعين", "farmers.edit": "تعديل مزارعين", "deliveries.create": "استلام توريدات", "deliveries.edit": "تعديل توريدات",
  evaluation: "التقييم", approval: "الاعتماد بسعر", finance: "المالية والدفعات", shipping: "الشحن والمشترون", export: "تنزيل الملفات", admin: "إدارة الحسابات",
};
/** permission check: role admin always passes; everyone else uses the explicit permission list */
export function can(user: { role?: string; permissions?: string[] } | null | undefined, ...anyOf: Perm[]) {
  if (!user) return false;
  if (user.role === "admin") return true;
  return anyOf.some((p) => (user.permissions ?? []).includes(p));
}

export type Buyer = TraceState["buyers"][number];
export type XDelivery = Delivery;
export type XPayment = Payment;
export type XLine = ShipmentLine;
export type XShipment = Shipment;
export type XGrower = Grower;
export type XState = TraceState;

export const UNKNOWN = "غير معروف";
export const known = (v: string | null | undefined) => (v && v.trim() ? v : UNKNOWN);
export const isLegacy = (x: { legacy?: boolean }) => x.legacy === true;
export const buyersOf = (s: XState) => s.buyers ?? [];
export const buyerName = (s: XState, sh: XShipment) => buyersOf(s).find((b) => b.id === sh.buyerId)?.name || sh.buyer || UNKNOWN;
/** recorded shipment total from known line allocations only; null if any line unknown */
export const linesTotal = (sh: XShipment) => sh.lines.some((l) => l.allocationUnknown) ? null : sh.lines.reduce((a, l) => a + l.weight, 0);

/** accepted weight; 0 only for current-workflow deliveries with evaluations (legacy never counted) */
export const accepted = (d: XDelivery) => !isLegacy(d) && d.evaluations.length ? d.evaluations[d.evaluations.length - 1].acceptedWeight : 0;
export const hasAccepted = (d: XDelivery) => !isLegacy(d) && d.evaluations.length > 0;
export const lastGrade = (d: XDelivery) => d.evaluations.length ? d.evaluations[d.evaluations.length - 1].grade : (d.recordedGrade || d.legacyGrade || "");

export function allocated(s: XState, deliveryId: string) {
  let t = 0;
  for (const sh of s.shipments) for (const l of sh.lines) if (l.deliveryId === deliveryId && !l.allocationUnknown) t += l.weight;
  return t;
}
export const remaining = (s: XState, d: XDelivery) => isLegacy(d) ? 0 : Math.max(0, Math.round((accepted(d) - allocated(s, d.id)) * 1000) / 1000);

/** per-currency ledger for a grower */
export function ledger(s: XState, growerId: string) {
  const m: Record<string, { due: number; paid: number }> = {};
  for (const d of s.deliveries) if (!isLegacy(d) && d.growerId === growerId && d.status === "approved" && d.currency && d.amount != null) {
    m[d.currency] ??= { due: 0, paid: 0 }; m[d.currency].due += d.amount;
  }
  for (const p of s.payments) if (!isLegacy(p) && p.growerId === growerId) { m[p.currency] ??= { due: 0, paid: 0 }; m[p.currency].paid += p.amount; }
  return Object.entries(m).map(([currency, v]) => ({ currency, due: round2(v.due), paid: round2(v.paid), balance: round2(v.due - v.paid) }));
}
export const round2 = (n: number) => Math.round(n * 100) / 100;

export type Action = TraceCommandAction;
type Ctx = { state: XState; refetch: () => void; run: (action: Action, payload: Record<string, unknown>) => Promise<TraceState | false>; pending: boolean };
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
  const run = useCallback(async (action: Action, payload: Record<string, unknown>) => {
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
      await qc.invalidateQueries({ queryKey: getGetCooperativeDashboardQueryKey() });
      await qc.invalidateQueries({ queryKey: getGetOfficialPaymentsReportQueryKey() });
      toast({ title: "تم الحفظ", description: actionLabel[action] });
      return updated;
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

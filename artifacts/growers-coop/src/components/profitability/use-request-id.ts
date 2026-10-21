import { useRef } from "react";

/** Same UUID for retries of an unchanged payload; a new one whenever the payload changes. */
export function useRequestId() {
  const ref = useRef<{ key: string; id: string } | null>(null);
  return {
    forPayload(payload: unknown) {
      const key = JSON.stringify(payload);
      if (!ref.current || ref.current.key !== key) ref.current = { key, id: crypto.randomUUID() };
      return ref.current.id;
    },
    reset() { ref.current = null; },
  };
}

export function mutationError(err: unknown, fallback: string): { stale: boolean; message: string } {
  const e = err as { status?: number; data?: { error?: string } };
  if (e?.status === 409) return { stale: true, message: e.data?.error ?? "تغيّر هذا السجل منذ فتحه. أعد تحميل البيانات ثم راجع القيم قبل الحفظ؛ لم تُفقد مدخلاتك." };
  return { stale: false, message: e?.data?.error ?? fallback };
}

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetCurrentAuthUser, getGetCurrentAuthUserQueryKey, useLogoutPasswordSession } from "@workspace/api-client-react";
import type { AuthUser } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";

type Ctx = { user: AuthUser | null; loading: boolean; error: boolean; retry: () => void; logout: () => Promise<void>; loggingOut: boolean };
const A = createContext(null as unknown as Ctx);
export const useAuth = () => useContext(A);

/** clear every cached tenant/business query except identity itself */
export function clearBusinessCache(qc: ReturnType<typeof useQueryClient>) {
  const authKey = getGetCurrentAuthUserQueryKey()[0];
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== authKey });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [, nav] = useLocation();
  const q = useGetCurrentAuthUser({ query: { queryKey: getGetCurrentAuthUserQueryKey(), refetchInterval: 45000, refetchOnWindowFocus: true, retry: 1 } });
  const user = q.data?.user ?? null;
  const fingerprint = user ? `${user.cooperativeId}|${user.id}|${user.role}|${[...user.permissions].sort().join(",")}` : "anon";
  const prev = useRef<string | null>(null);
  useEffect(() => {
    if (q.isLoading) return;
    // Login clears caches before publishing the new user. Clearing them again
    // after children mount aborts their first state request and leaves a spinner
    // until the polling interval. Remote sign-out/permission changes still clear.
    if (prev.current !== null && prev.current !== "anon" && prev.current !== fingerprint) clearBusinessCache(qc);
    prev.current = fingerprint;
  }, [fingerprint, q.isLoading, qc]);
  const { toast } = useToast();
  const out = useLogoutPasswordSession();
  const outRef = useRef(out.mutateAsync); outRef.current = out.mutateAsync;
  const logout = useCallback(async () => {
    try { await outRef.current(); }
    catch (e) {
      // only treat as logged out if the server says the session is already gone
      if ((e as { status?: number }).status !== 401) {
        toast({ variant: "destructive", title: "لم يتم تسجيل الخروج", description: "تعذر الوصول للخادم، الجلسة ما زالت قائمة. أعد المحاولة." });
        return;
      }
    }
    qc.clear();
    qc.setQueryData(getGetCurrentAuthUserQueryKey(), { user: null });
    nav("/");
  }, [qc, nav, toast]);
  return <A.Provider value={{ user, loading: q.isLoading, error: !!q.error && !q.data, retry: () => void q.refetch(), logout, loggingOut: out.isPending }}>{children}</A.Provider>;
}

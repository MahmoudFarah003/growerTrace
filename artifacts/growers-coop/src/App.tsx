import { type ReactNode } from 'react';
import { QueryCache, MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getGetCurrentAuthUserQueryKey } from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { TraceShell, Guard } from '@/components/trace-shell';
import Overview from '@/pages/trace-overview';
import Growers from '@/pages/trace-growers';
import { Deliveries, DeliveryDetail, DeliveryReceipt } from '@/pages/trace-deliveries';
import Pricing from '@/pages/trace-pricing';
import Payments, { PaymentDetail } from '@/pages/trace-payments';
import { Shipments, ShipmentDetail } from '@/pages/trace-shipments';
import Traceability from '@/pages/trace-traceability';
import Buyers from '@/pages/trace-buyers';
import { Staff, Audit } from '@/pages/trace-admin';
import Activate from '@/pages/activate';
import Register from '@/pages/register';
import LoginPage, { SetupRedirect } from '@/pages/login';
import ChangePasswordPage from '@/pages/change-password';
import { AuthProvider } from '@/lib/auth';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

// Legacy localStorage pages (pages/dashboard.tsx, pages/resources.tsx, components/layout.tsx, lib/store.ts)
// are preserved untouched; their browser data is never deleted.

const authKey = getGetCurrentAuthUserQueryKey();
const on401 = (e: unknown, key?: readonly unknown[]) => {
  if ((e as { status?: number } | null)?.status === 401 && key?.[0] !== authKey[0]) void queryClient.invalidateQueries({ queryKey: authKey });
};
const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (e, q) => on401(e, q.queryKey) }),
  mutationCache: new MutationCache({ onError: (e) => on401(e) }),
});

const g = (perm: Parameters<typeof Guard>[0]['perm'], C: () => ReactNode) => () => <Guard perm={perm}><C /></Guard>;

function Router() {
  return (
    <TraceShell>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Overview} />
          <Route path="/growers" component={Growers} />
          <Route path="/deliveries" component={Deliveries} />
          <Route path="/deliveries/:id/receipt" component={DeliveryReceipt} />
          <Route path="/deliveries/:id" component={DeliveryDetail} />
          <Route path="/pricing" component={g(['approval', 'finance'], Pricing)} />
          <Route path="/payments" component={g(['finance'], Payments)} />
          <Route path="/payments/:id" component={g(['finance'], PaymentDetail)} />
          <Route path="/shipments/manage" component={g(['shipping'], Shipments)} />
          <Route path="/shipments" component={g(['shipping'], Traceability)} />
          <Route path="/shipments/:id" component={g(['shipping'], ShipmentDetail)} />
          <Route path="/buyers" component={g(['shipping'], Buyers)} />
          <Route path="/staff" component={g(['admin'], Staff)} />
          <Route path="/audit" component={g(['admin'], Audit)} />
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </TraceShell>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <AuthProvider>
            <Switch>
              <Route path="/activate" component={Activate} />
              <Route path="/register" component={Register} />
              <Route path="/login" component={LoginPage} />
              <Route path="/setup" component={SetupRedirect} />
              <Route path="/change-password" component={ChangePasswordPage} />
              <Route><Router /></Route>
            </Switch>
          </AuthProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

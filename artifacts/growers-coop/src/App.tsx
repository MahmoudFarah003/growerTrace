import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { TraceShell } from '@/components/trace-shell';
import Overview from '@/pages/trace-overview';
import Growers from '@/pages/trace-growers';
import { Deliveries, DeliveryDetail } from '@/pages/trace-deliveries';
import Pricing from '@/pages/trace-pricing';
import Payments from '@/pages/trace-payments';
import { Shipments, ShipmentDetail } from '@/pages/trace-shipments';
import Buyers from '@/pages/trace-buyers';
import { Staff, Audit } from '@/pages/trace-admin';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

// Legacy localStorage pages (pages/dashboard.tsx, pages/resources.tsx, components/layout.tsx, lib/store.ts)
// are preserved untouched; their browser data is never deleted.

const queryClient = new QueryClient();

function Router() {
  return (
    <TraceShell>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Overview} />
          <Route path="/growers" component={Growers} />
          <Route path="/deliveries" component={Deliveries} />
          <Route path="/deliveries/:id" component={DeliveryDetail} />
          <Route path="/pricing" component={Pricing} />
          <Route path="/payments" component={Payments} />
          <Route path="/shipments" component={Shipments} />
          <Route path="/shipments/:id" component={ShipmentDetail} />
          <Route path="/buyers" component={Buyers} />
          <Route path="/staff" component={Staff} />
          <Route path="/audit" component={Audit} />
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
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

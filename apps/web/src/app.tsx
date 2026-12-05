import { Component, useEffect } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { WorkspaceLayout } from '@/components/app-shell';
import { LandingPage } from '@/pages/landing';
import { ForgotPasswordPage, ResetPasswordPage, SignInPage, SignUpPage } from '@/pages/auth';
import { InvitationPage } from '@/pages/invitation';
import { SetupPage } from '@/pages/setup';
import { DashboardPage } from '@/pages/dashboard';
import { OrdersPage } from '@/pages/orders';
import { NewOrderPage } from '@/pages/new-order';
import { AuditOrderDetailPage, OrderDetailPage } from '@/pages/order-detail';
import { AuditLayout, AuditOrdersPage } from '@/pages/audit';
import { SuppliersPage } from '@/pages/suppliers';
import { SettingsPage } from '@/pages/settings';
import { NotFoundPage } from '@/pages/not-found';

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, left: 0 });
  }, [pathname, hash]);
  return null;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep the diagnostic out of customer-facing UI, but make it inspectable.
    console.error('Pactora UI error', error.name, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
        <div className="max-w-md rounded-lg border border-line bg-surface p-6">
          <h1 className="text-lg font-semibold text-ink">The workspace could not render</h1>
          <p className="mt-2 text-sm leading-6 text-ink-2">
            No records were changed. Reloading usually clears a temporary display problem.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex h-9 items-center rounded-md bg-primary px-3.5 text-sm font-medium text-white hover:bg-primary-strong"
          >
            Reload Pactora
          </button>
        </div>
      </div>
    );
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/sign-up" element={<SignUpPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invitations/accept" element={<InvitationPage />} />
        <Route path="/audit" element={<AuditLayout />}>
          <Route index element={<AuditOrdersPage />} />
          <Route path="orders/:id" element={<AuditOrderDetailPage />} />
        </Route>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/app" element={<WorkspaceLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/new" element={<NewOrderPage />} />
          <Route path="orders/:id" element={<OrderDetailPage />} />
          <Route path="suppliers" element={<SuppliersPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppErrorBoundary>
  );
}

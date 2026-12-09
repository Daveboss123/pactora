import { Component, lazy, Suspense, useEffect } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { WorkspaceLayout } from '@/components/app-shell';
import { showcaseOnly } from '@/lib/release-mode';
import { LandingPage } from '@/pages/landing';
import { ForgotPasswordPage, ResetPasswordPage, SignInPage, SignUpPage } from '@/pages/auth';
import { InvitationPage } from '@/pages/invitation';
import { SetupPage } from '@/pages/setup';
import { DashboardPage } from '@/pages/dashboard';
import { OrdersPage } from '@/pages/orders';
import { NewOrderPage } from '@/pages/new-order';
import { AuditLayout, AuditOrdersPage } from '@/pages/audit';
import { SuppliersPage } from '@/pages/suppliers';
import { NotificationsPage } from '@/pages/notifications';
import { NotFoundPage } from '@/pages/not-found';

const loadOrder = () => import('@/pages/order-detail');
const loadSigning = () => import('@/pages/signing');
const DemoPage = lazy(() => import('@/pages/demo').then((module) => ({ default: module.DemoPage })));
const OrderDetailPage = lazy(() => loadOrder().then((module) => ({ default: module.OrderDetailPage })));
const AuditOrderDetailPage = lazy(() => loadOrder().then((module) => ({ default: module.AuditOrderDetailPage })));
const SettingsPage = lazy(() => import('@/pages/settings').then((module) => ({ default: module.SettingsPage })));
const SigningHistoryPage = lazy(() => loadSigning().then((module) => ({ default: module.SigningHistoryPage })));
const SigningReviewPage = lazy(() => loadSigning().then((module) => ({ default: module.SigningReviewPage })));

const deferred = (element: ReactNode) => (
  <Suspense fallback={<p role="status" className="py-6 text-sm text-ink-2">Loading page…</p>}>{element}</Suspense>
);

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
        <Route path="/demo" element={deferred(<DemoPage />)} />
        {showcaseOnly ? (
          <Route path="*" element={<div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-12">
            <h1 className="text-2xl font-semibold text-ink">This is the read-only Pactora preview</h1>
            <p className="mt-3 text-sm leading-6 text-ink-2">This URL does not host accounts or wallet signing. You can still follow the example order and inspect the verified Onyx transactions.</p>
            <Link to="/demo" className="mt-5 inline-flex min-h-11 items-center self-start rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-strong">Open the walkthrough</Link>
          </div>} />
        ) : <>
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/sign-up" element={<SignUpPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invitations/accept" element={<InvitationPage />} />
        <Route path="/audit" element={<AuditLayout />}>
          <Route index element={<AuditOrdersPage />} />
          <Route path="orders/:id" element={deferred(<AuditOrderDetailPage />)} />
        </Route>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/app" element={<WorkspaceLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/new" element={<NewOrderPage />} />
          <Route path="orders/:id/edit" element={<NewOrderPage />} />
          <Route path="orders/:id" element={deferred(<OrderDetailPage />)} />
          <Route path="suppliers" element={<SuppliersPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="settings" element={deferred(<SettingsPage />)} />
          <Route path="signing" element={deferred(<SigningHistoryPage />)} />
          <Route path="signing/:id" element={deferred(<SigningReviewPage />)} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
        </>}
      </Routes>
    </AppErrorBoundary>
  );
}

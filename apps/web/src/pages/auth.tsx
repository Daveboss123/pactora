import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Eye, EyeOff, MailCheck } from 'lucide-react';
import { ApiError, api, isUnauthorised } from '@/lib/api';
import { friendlyAuthError, requestPasswordReset, resendVerification, resetPassword, signIn, signUp } from '@/lib/auth';
import type { Me } from '@/lib/types';
import { cn } from '@/lib/utils';
import { FormError, useDocumentTitle } from '@/components/states';
import { Button, Field, Input, controlClass } from '@/components/ui';
import { BrandLogo } from '@/components/brand';

function authMessage(error: unknown) {
  return friendlyAuthError(error instanceof Error ? error.message : undefined, error instanceof ApiError ? error.code : undefined);
}

function nextPath(search: URLSearchParams, state: unknown) {
  const fromState = (state as { from?: string } | null)?.from;
  const raw = search.get('next') ?? fromState ?? '/app';
  return typeof raw === 'string' && /^\/(?![/\\])/.test(raw) ? raw : '/app';
}

export function AuthShell({
  title,
  description,
  children,
  footer,
  wide = false
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <a href="#main" className="sr-only-focusable fixed top-3 left-3 z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">
        Skip to content
      </a>
      <header className="border-b border-line bg-surface">
        <div className="public-rail flex h-16 items-center justify-between gap-3">
          <Link to="/" className="inline-flex min-h-11 items-center rounded-md" aria-label="Pactora home">
            <BrandLogo />
          </Link>
          <Link to="/" className="public-nav-link -mr-3 gap-2">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="public-rail flex flex-1 items-start justify-center py-8 sm:py-14">
        <div className={cn('w-full', wide ? 'max-w-[560px]' : 'max-w-[440px]')}>
          <h1 className="public-title">{title}</h1>
          {description ? <p className="mt-3 text-sm leading-6 text-ink-2">{description}</p> : null}
          <div className="mt-6 rounded-xl border border-line border-t-2 border-t-primary bg-surface p-5 sm:p-7">{children}</div>
          {footer ? <div className="mt-5 text-center text-[13px] leading-5 text-ink-2">{footer}</div> : null}
        </div>
      </main>
      <footer className="border-t border-line bg-surface">
        <p className="public-rail py-5 text-xs leading-5 text-ink-3">Pactora keeps purchase records private to the organisations that share them.</p>
      </footer>
    </div>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  error,
  hint,
  name
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
  hint?: string;
  name: string;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] leading-[18px] font-medium text-ink">
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-xs leading-4 text-ink-2">
          {hint}
        </p>
      ) : null}
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(controlClass, 'h-11 pr-12 sm:h-9')}
          required
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {error ? (
        <p id={errorId} className="text-[12.5px] leading-4 font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function CheckEmail({ email, onBack }: { email: string; onBack: () => void }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  return (
    <div>
      <div className="flex size-10 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-2" aria-hidden="true">
        <MailCheck className="size-5" />
      </div>
      <h2 className="mt-4 text-lg leading-6 font-semibold text-ink">Check your email</h2>
      <p className="mt-1.5 text-sm leading-6 text-ink-2">
        We sent a verification link to <span className="font-medium text-ink">{email}</span>. Open it, then sign in with the password you chose.
      </p>
      <div className="mt-5 flex flex-col gap-2">
        <Button
          variant="secondary"
          loading={state === 'sending'}
          onClick={async () => {
            setState('sending');
            setMessage('');
            try {
              await resendVerification(email);
              setState('sent');
              setMessage('A new verification link is on its way.');
            } catch (error) {
              setState('error');
              setMessage(authMessage(error));
            }
          }}
        >
          Resend verification email
        </Button>
        <Button variant="ghost" onClick={onBack}>
          Use a different email
        </Button>
      </div>
      {message ? (
        <p className={cn('mt-3 text-[13px] leading-5', state === 'error' ? 'text-danger' : 'text-success')} role="status">
          {message}
        </p>
      ) : null}
      <p className="mt-5 border-t border-line pt-4 text-[12.5px] leading-5 text-ink-3">
        Links expire after 30 minutes. If nothing arrives, check the spam folder before resending.
      </p>
    </div>
  );
}

export function SignInPage() {
  useDocumentTitle('Sign in');
  const [search] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(search.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const verified = search.get('verified') === 'true';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: typeof fieldErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = 'Enter the email address for your account.';
    if (!password) nextErrors.password = 'Enter your password.';
    setFieldErrors(nextErrors);
    setError('');
    if (Object.keys(nextErrors).length) return;

    setBusy(true);
    try {
      await signIn(email.trim().toLowerCase(), password);
      try {
        const account = await api<Me>('/me');
        queryClient.setQueryData(['me'], account);
        queryClient.invalidateQueries({ queryKey: ['organizations'] });
        navigate(nextPath(search, location.state), { replace: true });
      } catch (meError) {
        if (isUnauthorised(meError)) {
          setVerifyEmail(email.trim().toLowerCase());
        } else {
          setError(authMessage(meError));
        }
      }
    } catch (signInError) {
      setError(authMessage(signInError));
    } finally {
      setBusy(false);
    }
  };

  if (verifyEmail) {
    return (
      <AuthShell title="Verify your email" description="Your account exists, but the email address has not been verified yet.">
        <CheckEmail email={verifyEmail} onBack={() => setVerifyEmail(null)} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Sign in"
      description="Continue to your organisation's purchase record."
      footer={
        <>
          New to Pactora?{' '}
          <Link to="/sign-up" state={location.state} className="inline-flex items-center py-2 font-medium text-primary hover:text-primary-strong">
            Create an account
          </Link>
        </>
      }
    >
      {verified ? (
        <div className="mb-4 rounded-md border border-success/25 bg-success-soft px-3.5 py-3 text-[13px] leading-5 text-success" role="status">
          Email verified. Sign in to continue.
        </div>
      ) : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <Field label="Email" error={fieldErrors.email}>
          <Input
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@company.com"
            required
          />
        </Field>
        <div>
          <PasswordField
            label="Password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            error={fieldErrors.password}
          />
          <div className="flex justify-end">
            <Link to="/forgot-password" className="inline-flex min-h-11 items-center rounded px-1 text-[12.5px] font-medium text-primary hover:text-primary-strong sm:min-h-9">
              Forgot password?
            </Link>
          </div>
        </div>
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-1 w-full">
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}

export function SignUpPage() {
  useDocumentTitle('Create account');
  const location = useLocation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid work email address.';
    if (form.password.length < 12) next.password = 'Use at least 12 characters.';
    if (form.password.length > 128) next.password = 'Use 128 characters or fewer.';
    if (form.confirm !== form.password) next.confirm = 'The passwords do not match.';
    setErrors(next);
    setError('');
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await signUp({ email: form.email.trim().toLowerCase(), password: form.password, name: form.name.trim() });
      setCreated(form.email.trim().toLowerCase());
    } catch (signUpError) {
      setError(authMessage(signUpError));
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <AuthShell title="Create your account" description="One more step before you can use the workspace.">
        <CheckEmail email={created} onBack={() => setCreated(null)} />
        <div className="mt-4 border-t border-line pt-4">
          {String((location.state as { from?: string } | null)?.from ?? '').startsWith('/invitations/accept#') ? (
            <p className="mb-2 text-sm text-ink-2">Once verified, reopen your original invitation link to finish joining.</p>
          ) : null}
          <Button variant="ghost" onClick={() => navigate('/sign-in', { state: location.state })}>
            Go to sign in
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      description="Set up the person account first. You will add your organisation next."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/sign-in" state={location.state} className="inline-flex items-center py-2 font-medium text-primary hover:text-primary-strong">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <Field label="Full name" error={errors.name}>
          <Input
            name="name"
            autoComplete="name"
            value={form.name}
            onChange={(event) => set('name')(event.target.value)}
            placeholder="Ada Okafor"
            required
          />
        </Field>
        <Field label="Work email" error={errors.email} hint="This address receives verification and invitation links.">
          <Input
            type="email"
            name="email"
            autoComplete="email"
            value={form.email}
            onChange={(event) => set('email')(event.target.value)}
            placeholder="you@company.com"
            required
          />
        </Field>
        <PasswordField
          label="Password"
          name="new-password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={errors.password}
          hint="At least 12 characters."
        />
        <PasswordField
          label="Confirm password"
          name="confirm-password"
          autoComplete="new-password"
          value={form.confirm}
          onChange={set('confirm')}
          error={errors.confirm}
        />
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-1 w-full">
          Create account
        </Button>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  useDocumentTitle('Reset password');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter the email address for your account.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await requestPasswordReset(email.trim().toLowerCase());
      setSent(true);
    } catch (requestError) {
      setError(authMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      description="Enter your account email and we will send a link to choose a new password."
      footer={
        <Link to="/sign-in" className="inline-flex items-center py-2 font-medium text-primary hover:text-primary-strong">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <div role="status">
          <h2 className="text-lg leading-6 font-semibold text-ink">Check your email</h2>
          <p className="mt-1.5 text-sm leading-6 text-ink-2">
            If an account exists for <span className="font-medium text-ink">{email}</span>, a reset link is on its way. It expires after 30 minutes.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormError>{error}</FormError>
          <Field label="Email">
            <Input
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              required
            />
          </Field>
          <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-1 w-full">
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  useDocumentTitle('Choose a new password');
  const [search] = useSearchParams();
  const token = search.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <AuthShell title="This reset link is incomplete" description="Open the full link from your email, or request a new one.">
        <Button variant="primary" size="lg" className="w-full" onClick={() => window.location.assign('/forgot-password')}>
          Request a new link
        </Button>
      </AuthShell>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    if (password.length < 12) next.password = 'Use at least 12 characters.';
    if (confirm !== password) next.confirm = 'The passwords do not match.';
    setErrors(next);
    setError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (resetError) {
      setError(authMessage(resetError));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthShell title="Password changed" description="Your other sessions have been signed out.">
        <Link
          to="/sign-in"
          className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-white hover:bg-primary-strong"
        >
          Sign in with the new password
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" description="Use at least 12 characters. Signing in again is required afterwards.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          error={errors.password}
        />
        <PasswordField
          label="Confirm new password"
          name="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={setConfirm}
          error={errors.confirm}
        />
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-1 w-full">
          Save new password
        </Button>
      </form>
    </AuthShell>
  );
}

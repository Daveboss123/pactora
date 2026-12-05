import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Mail } from 'lucide-react';
import { ApiError, claimInvitation, errorMessage, isUnauthorised, listOrganizations, me } from '@/lib/api';
import { signOut } from '@/lib/auth';
import type { Organization } from '@/lib/types';
import { cn } from '@/lib/utils';
import { FormError, Notice, useDocumentTitle } from '@/components/states';
import { Button, Field, Select } from '@/components/ui';
import { OrganisationFields, defaultProfile, toProfile, validateProfile } from '@/components/org-fields';
import type { ProfileDraft } from '@/components/org-fields';
import { AuthShell } from './auth';

type ClaimResult = { organizationId: string | null; orderId: string | null; relationshipId: string | null };

export function InvitationPage() {
  useDocumentTitle('Accept invitation');
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: me });
  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: listOrganizations,
    enabled: meQuery.isSuccess
  });

  const token = useMemo(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '', [location.hash]);

  const [stage, setStage] = useState<'intro' | 'supplier'>('intro');
  const [choice, setChoice] = useState<'new' | 'existing'>('new');
  const [existingOrgId, setExistingOrgId] = useState('');
  const [lightweight, setLightweight] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft>(defaultProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ClaimResult | null>(null);

  // Do not put the one-time secret in a query string or verification callback.
  const signInState = { from: `/invitations/accept#token=${encodeURIComponent(token)}` };

  if (result) {
    const reviewing = !result.organizationId && result.orderId;
    return (
      <AuthShell title="Invitation accepted">
        <Notice tone="success" title={reviewing ? 'Read-only access granted' : result.relationshipId ? 'Supplier relationship linked' : 'Workspace access granted'}>
          {reviewing ? 'You can review this order without joining the organisation.' : result.relationshipId && result.orderId
            ? 'The buyer can now share the order with your organisation. Until then, their draft stays private.'
            : 'The organisation is now available in your workspace.'}
        </Notice>
        <Link
          to={reviewing ? `/audit/orders/${result.orderId}` : result.relationshipId ? '/app/orders' : '/app'}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-strong"
        >
          {reviewing ? 'Open shared order' : 'Open workspace'}
        </Link>
      </AuthShell>
    );
  }
  if (meQuery.isError && isUnauthorised(meQuery.error) && token) {
    return <Navigate to="/sign-in" state={signInState} replace />;
  }
  if (!token) {
    return (
      <AuthShell title="This invitation link is incomplete" description="The link is missing its one-time token.">
        <p className="text-sm leading-6 text-ink-2">
          Ask the organisation that invited you to send the link again. Invitation links are tied to the email address they were sent
          to and cannot be guessed.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Link
            to="/sign-in"
            className="inline-flex h-11 items-center justify-center rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2"
          >
            Go to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }
  if (meQuery.isPending || (meQuery.isSuccess && organizationsQuery.isPending)) {
    return (
      <AuthShell title="Accept invitation" description="Checking your account and the invitation.">
        <p className="text-sm text-ink-2" role="status">
          Loading…
        </p>
      </AuthShell>
    );
  }
  if (meQuery.isError) {
    return (
      <AuthShell title="Accept invitation" description="Your account could not be loaded.">
        <FormError>{errorMessage(meQuery.error)}</FormError>
      </AuthShell>
    );
  }

  const organisations = organizationsQuery.data ?? [];
  const eligible = organisations.filter(
    (org) => !org.scoped_order_id && org.mode !== 'buyer' && (org.role === 'owner' || org.role === 'admin' || org.role === 'supplier_admin')
  );

  const accept = async (extra?: { profile?: ReturnType<typeof toProfile>; existingOrgId?: string; lightweight?: boolean }) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const claimed = await claimInvitation({ token, ...extra });
      setResult(claimed);
      try {
        if (claimed.organizationId) localStorage.setItem('pactora:active-org', claimed.organizationId);
      } catch {
        /* ignore */
      }
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      void queryClient.invalidateQueries({ queryKey: ['audit-orders'] });
      navigate('/invitations/accept', { replace: true });
    } catch (claimError) {
      if (claimError instanceof ApiError && claimError.code === 'PROFILE_REQUIRED') {
        setStage('supplier');
        setError('');
      } else if (claimError instanceof ApiError && claimError.code === 'INVITE_SCOPE_REQUIRED') {
        setError('This is an ongoing supplier invitation. Clear “Limit access to one purchase order” and try again.');
      } else {
        setError(errorMessage(claimError));
      }
    } finally {
      setBusy(false);
    }
  };

  const submitSupplier = async (event: FormEvent) => {
    event.preventDefault();
    if (choice === 'existing') {
      if (!existingOrgId) {
        setError('Choose the organisation that should act as the supplier.');
        return;
      }
      await accept({ existingOrgId });
      return;
    }
    const next = validateProfile(draft);
    setErrors(next);
    setError('');
    if (Object.keys(next).length) return;
    await accept({ profile: toProfile(draft), lightweight });
  };

  if (stage === 'supplier') {
    return (
      <AuthShell
        wide
        title="Set up the supplier side"
        description="This invitation is for a supplier. Choose whether to use an organisation you already belong to, or create one for this business."
      >
        <form onSubmit={submitSupplier} noValidate className="flex flex-col gap-5">
          <FormError>{error}</FormError>
          <fieldset>
            <legend className="text-[13px] font-medium text-ink">How should this supplier be set up?</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[
                { value: 'new' as const, title: 'New supplier organisation', body: 'Create a supplier profile for this business.' },
                { value: 'existing' as const, title: 'Existing organisation', body: 'Use a supplier organisation you already manage.' }
              ].map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    'cursor-pointer rounded-lg border p-4 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary',
                    choice === option.value ? 'border-primary bg-primary-soft/50' : 'border-line bg-surface hover:bg-surface-2/70'
                  )}
                >
                  <input
                    type="radio"
                    name="supplier-choice"
                    value={option.value}
                    checked={choice === option.value}
                    onChange={() => setChoice(option.value)}
                    disabled={busy}
                    className="sr-only"
                  />
                  <span className="block text-[13px] font-medium text-ink">{option.title}</span>
                  <span className="mt-0.5 block text-[12px] leading-[18px] text-ink-2">{option.body}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {choice === 'existing' ? (
            eligible.length ? (
              <Field label="Supplier organisation" hint="You must be an owner, admin or supplier admin of this organisation.">
                <Select value={existingOrgId} disabled={busy} onChange={(event) => setExistingOrgId(event.target.value)}>
                  <option value="">Choose an organisation</option>
                  {eligible.map((org: Organization) => (
                    <option key={org.id} value={org.id}>
                      {org.profile.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <Notice tone="warning" title="No eligible organisation">
                {organizationsQuery.isError ? 'Existing organisations could not be loaded. Try refreshing the page.' : 'You do not manage a full supplier organisation yet. Create a new one for this invitation.'}
              </Notice>
            )
          ) : (
            <>
              <OrganisationFields draft={draft} onChange={setDraft} errors={errors} disabled={busy} />
              <label className="flex min-h-11 items-start gap-3 py-2 text-[13px] leading-5 text-ink">
                <input name="lightweight" type="checkbox" disabled={busy} checked={lightweight} onChange={(event) => setLightweight(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
                <span>
                  Limit access to one purchase order
                  <span className="block text-xs text-ink-2">Choose this only if the buyer invited you for a specific order.</span>
                </span>
              </label>
            </>
          )}

          <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" onClick={() => setStage('intro')} disabled={busy}>
              Back
            </Button>
            <Button type="submit" variant="primary" loading={busy} disabled={choice === 'existing' && !eligible.length} className="sm:min-w-[170px]">
              Accept invitation
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Accept invitation"
      description="This link adds you to a private workspace or a single purchase order."
    >
      <div className="flex items-start gap-3 rounded-md border border-line bg-surface-2/60 px-3.5 py-3">
        <Mail className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden="true" />
        <div className="min-w-0 text-[13px] leading-5">
          <p className="text-ink-2">Signed in as</p>
          <p className="font-medium break-all text-ink">{meQuery.data.email}</p>
        </div>
      </div>
      <p className="mt-4 text-[13px] leading-5 text-ink-2">
        The invitation only works for this email address. If it was sent somewhere else, sign out and open the link with that account.
      </p>
      <div className="mt-5 flex flex-col gap-4">
        <FormError>{error}</FormError>
        <Button variant="primary" size="lg" loading={busy} className="w-full" onClick={() => void accept()}>
          Accept invitation
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          className="self-start"
          onClick={async () => {
            setBusy(true);
            try {
              await signOut();
              queryClient.clear();
              navigate('/sign-in', { replace: true, state: signInState });
            } catch (signOutError) {
              setError(errorMessage(signOutError));
              setBusy(false);
            }
          }}
        >
          Use a different account
        </Button>
      </div>
    </AuthShell>
  );
}

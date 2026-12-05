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

  const token = useMemo(() => {
    const fromHash = new URLSearchParams(location.hash.replace(/^#/, '')).get('token');
    return fromHash ?? new URLSearchParams(location.search).get('token') ?? '';
  }, [location.hash, location.search]);

  const [stage, setStage] = useState<'intro' | 'supplier'>('intro');
  const [choice, setChoice] = useState<'new' | 'existing'>('new');
  const [existingOrgId, setExistingOrgId] = useState('');
  const [draft, setDraft] = useState<ProfileDraft>(defaultProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ClaimResult | null>(null);

  const signInPath = `/sign-in?next=${encodeURIComponent(`/invitations/accept#token=${token}`)}`;

  if (meQuery.isError && isUnauthorised(meQuery.error) && token) {
    return <Navigate to={signInPath} replace />;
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
  if (meQuery.isPending || organizationsQuery.isPending) {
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
    (org) => org.mode !== 'buyer' && (org.role === 'owner' || org.role === 'admin' || org.role === 'supplier_admin')
  );

  const accept = async (extra?: { profile?: ReturnType<typeof toProfile>; existingOrgId?: string }) => {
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
      await queryClient.invalidateQueries({ queryKey: ['organizations'] });
      navigate(claimed.orderId ? `/app/orders/${claimed.orderId}` : '/app', { replace: true });
    } catch (claimError) {
      if (claimError instanceof ApiError && claimError.code === 'PROFILE_REQUIRED') {
        setStage('supplier');
        setError('');
      } else if (claimError instanceof ApiError && claimError.code === 'INVITE_SCOPE_REQUIRED') {
        setError('This supplier invitation is limited to a purchase order, but the order is no longer available. Ask for a new invitation.');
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
    await accept({ profile: toProfile(draft) });
  };

  if (result) {
    return (
      <AuthShell title="Invitation accepted" description="The shared record is ready.">
        <Notice tone="success" title="You now have access">
          {result.orderId ? 'The purchase order has been added to your workspace.' : 'The organisation has been added to your workspace.'}
        </Notice>
        <Link
          to={result.orderId ? `/app/orders/${result.orderId}` : '/app'}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-strong"
        >
          Open workspace
        </Link>
      </AuthShell>
    );
  }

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
                    'cursor-pointer rounded-lg border p-3.5 transition-colors',
                    choice === option.value ? 'border-primary bg-primary-soft/50' : 'border-line bg-surface hover:bg-surface-2/70'
                  )}
                >
                  <input
                    type="radio"
                    name="supplier-choice"
                    value={option.value}
                    checked={choice === option.value}
                    onChange={() => setChoice(option.value)}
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
                <Select value={existingOrgId} onChange={(event) => setExistingOrgId(event.target.value)}>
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
                You do not manage a supplier organisation yet. Create a new one for this invitation.
              </Notice>
            )
          ) : (
            <OrganisationFields draft={draft} onChange={setDraft} errors={errors} disabled={busy} />
          )}

          <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" onClick={() => setStage('intro')} disabled={busy}>
              Back
            </Button>
            <Button type="submit" variant="primary" loading={busy} className="sm:min-w-[170px]">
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
        <button
          type="button"
          className="self-start rounded text-[12.5px] font-medium text-ink-2 hover:text-ink"
          onClick={async () => {
            await signOut();
            queryClient.clear();
            navigate(signInPath, { replace: true });
          }}
        >
          Use a different account
        </button>
      </div>
    </AuthShell>
  );
}

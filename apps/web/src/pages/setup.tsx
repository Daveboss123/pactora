import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Building2, ShoppingCart, Truck } from 'lucide-react';
import { errorMessage, isUnauthorised, listOrganizations, me } from '@/lib/api';
import { createOrganization } from '@/lib/api';
import type { OrgMode, Organization } from '@/lib/types';
import { cn } from '@/lib/utils';
import { BrandMark } from '@/components/app-shell';
import { FormError, Notice, useDocumentTitle } from '@/components/states';
import { Button } from '@/components/ui';
import { OrganisationFields, defaultProfile, toProfile, validateProfile } from '@/components/org-fields';
import type { ProfileDraft } from '@/components/org-fields';

const modes: { value: OrgMode; label: string; description: string; icon: typeof Building2 }[] = [
  { value: 'buyer', label: 'Buying organisation', description: 'You place purchase orders with suppliers.', icon: ShoppingCart },
  { value: 'supplier', label: 'Supplier organisation', description: 'You accept and fulfil orders from buyers.', icon: Truck },
  { value: 'both', label: 'Buying and supplying', description: 'You do both, with separate relationships on each side.', icon: Building2 }
];

export function SetupPage() {
  useDocumentTitle('Set up your organisation');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: me });
  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: listOrganizations,
    enabled: meQuery.isSuccess
  });

  const [mode, setMode] = useState<OrgMode>('buyer');
  const [draft, setDraft] = useState<ProfileDraft>(defaultProfile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (meQuery.isError && isUnauthorised(meQuery.error)) return <Navigate to="/sign-in" replace state={{ from: '/setup' }} />;
  if (meQuery.isPending || organizationsQuery.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas" role="status" aria-label="Loading">
        <BrandMark className="size-7" />
      </div>
    );
  }

  const existing = organizationsQuery.data ?? [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = validateProfile(draft);
    setErrors(next);
    setError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const created = await createOrganization({ mode, profile: toProfile(draft) });
      try {
        localStorage.setItem('pactora:active-org', created.id);
      } catch {
        /* ignore */
      }
      await queryClient.invalidateQueries({ queryKey: ['organizations'] });
      navigate('/app', { replace: true });
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-[1040px] items-center justify-between px-5 sm:px-8">
          <Link to="/app" className="flex items-center gap-2.5 rounded-md" aria-label="Pactora workspace">
            <BrandMark className="size-7" />
            <span className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Pactora</span>
          </Link>
          {existing.length ? (
            <Link to="/app" className="rounded-md text-[13px] font-medium text-ink-2 hover:text-ink">
              Back to workspace
            </Link>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1040px] px-5 py-8 sm:px-8 sm:py-12">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-12">
          <div className="max-w-[600px]">
            <h1 className="text-[26px] leading-[32px] font-semibold tracking-[-0.02em] text-ink">Set up your organisation</h1>
            <p className="mt-2 text-sm leading-6 text-ink-2">
              This creates a separate workspace with its own orders, members and wallet authority. You can create another organisation
              later from the organisation switcher.
            </p>

            {existing.length ? (
              <Notice tone="info" className="mt-5" title="You already belong to a workspace">
                {existing.map((org) => org.profile.name).join(', ')}. Creating a new organisation does not merge records from the
                existing one.
              </Notice>
            ) : null}

            <form onSubmit={submit} noValidate className="mt-7 flex flex-col gap-6">
              <FormError>{error}</FormError>

              <fieldset>
                <legend className="text-[13px] leading-[18px] font-medium text-ink">How will this organisation use Pactora?</legend>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                  {modes.map((option) => {
                    const Icon = option.icon;
                    const selected = mode === option.value;
                    return (
                      <label
                        key={option.value}
                        className={cn(
                          'flex cursor-pointer flex-col gap-2 rounded-lg border p-3.5 transition-colors',
                          selected ? 'border-primary bg-primary-soft/50' : 'border-line bg-surface hover:bg-surface-2/70'
                        )}
                      >
                        <input
                          type="radio"
                          name="mode"
                          value={option.value}
                          checked={selected}
                          onChange={() => setMode(option.value)}
                          className="sr-only"
                        />
                        <span className="flex items-center justify-between">
                          <Icon className={cn('size-4', selected ? 'text-primary' : 'text-ink-3')} aria-hidden="true" />
                          <span
                            className={cn(
                              'flex size-4 items-center justify-center rounded-full border',
                              selected ? 'border-primary bg-primary' : 'border-line bg-surface'
                            )}
                            aria-hidden="true"
                          >
                            {selected ? <span className="size-1.5 rounded-full bg-white" /> : null}
                          </span>
                        </span>
                        <span className="text-[13px] leading-5 font-medium text-ink">{option.label}</span>
                        <span className="text-[12px] leading-[18px] text-ink-2">{option.description}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="border-t border-line pt-6">
                <h2 className="text-[15px] leading-6 font-semibold text-ink">Business details</h2>
                <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
                  These appear on the order record and on invitations sent from this workspace.
                </p>
                <div className="mt-4">
                  <OrganisationFields draft={draft} onChange={setDraft} errors={errors} disabled={busy} />
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[12px] leading-5 text-ink-3">You can change these details later in Settings.</p>
                <Button type="submit" variant="primary" size="lg" loading={busy} className="sm:min-w-[190px]">
                  Create workspace
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </form>
          </div>

          <aside className="mt-10 lg:mt-0">
            <div className="rounded-lg border border-line bg-surface p-5">
              <h2 className="text-[13px] font-semibold text-ink">What happens next</h2>
              <ol className="mt-3 space-y-4">
                {[
                  {
                    title: 'Add the people who act for you',
                    body: 'Invite purchasing, receiving, finance or an auditor to this organisation.'
                  },
                  {
                    title: 'Link a signing wallet',
                    body: 'An owner or admin authorises the wallet that signs approvals. Pactora never stores the key.'
                  },
                  {
                    title: 'Start with one order',
                    body: 'Draft the terms and invite the supplier. The order is private until both sides share it.'
                  }
                ].map((item, index) => (
                  <li key={item.title} className="flex gap-3">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-[10.5px] font-medium text-ink-2">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-[12.5px] leading-5 font-medium text-ink">{item.title}</p>
                      <p className="mt-0.5 text-[12px] leading-[18px] text-ink-2">{item.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <p className="mt-4 text-[12px] leading-5 text-ink-3">
              Supplier invited to a single order? Open the invitation link from the email instead of creating an organisation here.
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}

export function existingOrganisationLabel(org: Organization) {
  return org.profile.name;
}

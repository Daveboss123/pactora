import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, ShieldCheck, Wallet } from 'lucide-react';
import { chainDiagnostics, errorMessage, getOrganization, listMembers, updateMember, updateOrganization } from '@/lib/api';
import { updateName } from '@/lib/auth';
import { formatDate, formatDateTime, relativeTime, shortId, truncateMiddle } from '@/lib/format';
import { chainRegistered } from '@/lib/signing';
import type { Member, Me, Organization, Role } from '@/lib/types';
import { canManage, useWorkspace } from '@/components/app-shell';
import { InvitationSection, teamInviteRoles } from '@/components/invitations';
import { Details, Detail, ErrorPanel, FormError, Notice, PageHeader, Skeleton, useDocumentTitle } from '@/components/states';
import { IntentBadge, modeLabels, roleLabels } from '@/components/status';
import { Badge, Button, Card, CardHeader, CopyButton, Field, Input, Mono, Select } from '@/components/ui';
import { OrganisationFields, draftFromProfile, toProfile, validateProfile } from '@/components/org-fields';
import type { ProfileDraft } from '@/components/org-fields';
import { SignatoriesSection, SupplierPromotionControls, UnlinkWalletControl, WalletLinkControls } from '@/components/wallet-settings';
import { OwnershipSection } from '@/components/ownership';
import { SigningSetup } from '@/components/signing-setup';

export function SettingsPage() {
  const { org, me } = useWorkspace();
  useDocumentTitle('Settings');
  // The workspace list omits ownership bindings, so the detailed record supplies them.
  const detailed = useQuery({
    queryKey: ['organization', org.id],
    queryFn: () => getOrganization(org.id),
    enabled: !org.scoped_order_id || (org.role === 'owner' && chainRegistered(org))
  });
  const ownershipOrg = detailed.data ?? org;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        meta={
          <>
            <Badge tone="neutral" dot={false}>
              {roleLabels[org.role]}
            </Badge>
            <Badge tone="neutral" dot={false}>
              {modeLabels[org.mode]}
            </Badge>
          </>
        }
        description="Business details, team access, signing wallets and the health of this organisation's chain record."
      />

      {org.role === 'owner' ? <SigningSetup key={org.id} org={org} me={me} /> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-6">
          <OrganisationSection key={`org-${org.id}`} org={org} />
          {canManage(org.role) && !org.scoped_order_id ? <TeamSection key={`team-${org.id}-${org.role}`} org={org} me={me} /> : null}
          {canManage(org.role) && !org.scoped_order_id && chainRegistered(org) ? <SignatoriesSection key={`signers-${org.id}-${org.role}`} org={org} me={me} /> : null}
          {org.role === 'owner' && !org.scoped_order_id && chainRegistered(org) ? <OwnershipSection key={`owner-${org.id}`} org={ownershipOrg} me={me} /> : null}
          {org.role !== 'owner' && ownershipOrg.next_owner_binding_id && !org.scoped_order_id && chainRegistered(org) ? <OwnershipSection key={`owner-accept-${org.id}`} org={ownershipOrg} me={me} /> : null}
        </div>
        <div className="flex flex-col gap-6">
          <AccountSection key={`account-${me.id}`} me={me} />
          <div id="signing-wallets" tabIndex={-1} className="scroll-mt-20">
            <WalletSection me={me} ownerBindingId={ownershipOrg.owner_binding_id} />
          </div>
          <ChainSection key={`chain-${org.id}`} org={org} me={me} />
        </div>
      </div>
    </div>
  );
}

function OrganisationSection({ org }: { org: Organization }) {
  const { refresh } = useWorkspace();
  const editable = canManage(org.role);
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromProfile(org.profile));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const normalised = toProfile(draft);
  const changed =
    normalised.name !== org.profile.name ||
    normalised.country !== org.profile.country ||
    normalised.businessType !== org.profile.businessType ||
    normalised.currency !== org.profile.currency ||
    normalised.timezone !== org.profile.timezone;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = validateProfile(draft);
    setErrors(next);
    setError('');
    setSaved(false);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await updateOrganization(org.id, toProfile(draft));
      await refresh();
      setSaved(true);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Organisation"
        description={
          editable
            ? 'These details appear on the shared order record and on invitations sent from this workspace.'
            : 'Only owners, admins and supplier admins can edit these details.'
        }
      />
      <div className="p-5">
        {editable ? (
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            <FormError>{error}</FormError>
            {saved ? (
              <Notice tone="success" live title="Organisation details saved">
                The updated profile is used on new activity from this organisation.
              </Notice>
            ) : null}
            <OrganisationFields draft={draft} onChange={setDraft} errors={errors} disabled={busy} />
            <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[12px] text-ink-3">Country and currency changes do not rewrite existing orders.</p>
              <div className="flex items-center gap-3">
                {changed && !busy ? <span className="text-[12px] text-warning">Unsaved changes</span> : null}
                <Button type="submit" variant="primary" loading={busy} disabled={!changed} className="ml-auto sm:ml-0">
                  Save changes
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <Details>
            <Detail label="Organisation name">{org.profile.name}</Detail>
            <Detail label="Country">
              <Mono>{org.profile.country}</Mono>
            </Detail>
            <Detail label="Business type">{org.profile.businessType}</Detail>
            <Detail label="Order currency">{org.profile.currency}</Detail>
            <Detail label="Time zone">{org.profile.timezone.replaceAll('_', ' ')}</Detail>
          </Details>
        )}
      </div>
    </Card>
  );
}

function AccountSection({ me }: { me: Me }) {
  const { refresh } = useWorkspace();
  const [name, setName] = useState(me.name);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSaved(false);
    if (!name.trim()) {
      setError('Enter your name.');
      return;
    }
    setBusy(true);
    try {
      await updateName(name.trim());
      await refresh();
      setSaved(true);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Your Pactora account" description="You can switch between organisations this email belongs to without changing who is signed in." />
      <div className="p-5">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormError>{error}</FormError>
          {saved ? (
            <Notice tone="success" live>
              Name updated.
            </Notice>
          ) : null}
          <Field label="Full name">
            <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={100} />
          </Field>
          <Field label="Email" hint="Used for sign-in, verification and invitations.">
            <Input value={me.email} readOnly disabled />
          </Field>
          <div className="flex justify-end border-t border-line pt-4">
            <Button type="submit" variant="secondary" loading={busy} disabled={!name.trim() || name.trim() === me.name}>
              Update name
            </Button>
          </div>
        </form>
      </div>
    </Card>
  );
}

function WalletSection({ me, ownerBindingId }: { me: Me; ownerBindingId?: string | null }) {
  return (
    <Card>
      <CardHeader title="Signing wallets" description="These wallets are linked to your Pactora account, not to this browser profile. Each organisation grants signing authority separately." />
      <div className="flex flex-col gap-4 p-5">
        {me.wallets.length === 0 ? (
          <div className="flex gap-3">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-2" aria-hidden="true">
              <Wallet className="size-4" />
            </span>
            <p className="text-[13px] leading-5 text-ink-2">
              No wallet is linked to this account yet. Link a wallet to prove you control it before requesting signing authority.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {me.wallets.map((wallet) => (
              <li key={wallet.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <Mono title={wallet.address} className="block truncate text-ink">
                    {truncateMiddle(wallet.address, 16, 8)}
                  </Mono>
                  <p className="mt-0.5 text-[11.5px] text-ink-3">Linked {formatDate(wallet.linked_at)}</p>
                  {wallet.active && wallet.id === ownerBindingId ? (
                    <p className="mt-1 text-xs font-medium text-ink-2">Confirmed owner wallet for this organisation</p>
                  ) : null}
                </div>
                {wallet.active ? <Badge tone="success">Linked</Badge> : <Badge tone="neutral">Inactive</Badge>}
                <CopyButton value={wallet.address} label="Copy wallet address" />
                <UnlinkWalletControl wallet={wallet} />
              </li>
            ))}
          </ul>
        )}
        <WalletLinkControls me={me} />
      </div>
    </Card>
  );
}

const supplierRoles: Role[] = ['supplier_operator', 'auditor'];
const standardRoles: Role[] = ['admin', 'purchasing', 'receiver', 'finance', 'supplier_admin', 'supplier_operator', 'auditor'];

function TeamSection({ org, me }: { org: Organization; me: Me }) {
  const { refresh } = useWorkspace();
  const members = useQuery({ queryKey: ['members', org.id], queryFn: () => listMembers(org.id) });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const inviteRoles = teamInviteRoles(org);
  const canEdit = (member: Member) =>
    member.user_id !== me.id && member.role !== 'owner' && !org.sync_conflict &&
    (org.role === 'owner' || member.role !== 'admin') &&
    (org.role !== 'supplier_admin' || (org.mode !== 'buyer' && supplierRoles.includes(member.role)));

  const save = async (member: Member, patch: { role?: Role; active?: boolean }) => {
    if (saving || !canEdit(member)) return;
    setError('');
    setSaving(member.user_id);
    try {
      await updateMember(org.id, member.user_id, { role: patch.role ?? member.role, active: patch.active ?? member.active });
      await Promise.all([members.refetch(), refresh()]);
      setConfirming(null);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(null);
    }
  };

  const roleOptions = org.role === 'supplier_admin' ? supplierRoles : org.role === 'admin' ? standardRoles.filter((role) => role !== 'admin') : standardRoles;

  return (
    <Card>
      <CardHeader
        title="Team and permissions"
        description="Manage who can work in this organisation. Workspace access and signing permissions are separate."
      />
      <div className="p-5">
        <FormError className="mb-4">{error}</FormError>
        {members.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-5/6" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        ) : members.isError ? (
          <ErrorPanel error={members.error} onRetry={() => void members.refetch()} />
        ) : (
          <ul className="divide-y divide-line">
            {(members.data ?? []).map((member) => {
              const isSelf = member.user_id === me.id;
              return (
                <li key={member.user_id} className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">
                        <span className="min-w-0 wrap-anywhere">{member.name}</span>
                        {isSelf ? <Badge tone="neutral">You</Badge> : null}
                        {!member.active ? <Badge tone="warning">Paused</Badge> : null}
                      </p>
                    </div>
                    {!canEdit(member) ? (
                      <Badge tone={member.role === 'owner' ? 'primary' : 'neutral'} dot={false}>
                        {roleLabels[member.role]}
                      </Badge>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="w-[170px] max-w-full">
                          <label htmlFor={`role-${member.user_id}`} className="sr-only">
                            Role for {member.name}
                          </label>
                          <Select
                            id={`role-${member.user_id}`}
                            value={member.role}
                            disabled={Boolean(saving)}
                            onChange={(event) => void save(member, { role: event.target.value as Role })}
                          >
                            {roleOptions.map((role) => (
                              <option key={role} value={role}>
                                {roleLabels[role]}
                              </option>
                            ))}
                          </Select>
                        </div>
                        {confirming === member.user_id ? (
                          <span className="flex items-center gap-1.5">
                            <Button
                              variant="danger"
                              loading={saving === member.user_id}
                              disabled={Boolean(saving)}
                              onClick={() => void save(member, { active: false })}
                            >
                              Confirm deactivate
                            </Button>
                            <Button variant="ghost" disabled={Boolean(saving)} onClick={() => setConfirming(null)}>
                              Cancel
                            </Button>
                          </span>
                        ) : member.active ? (
                          <Button variant="ghost" disabled={Boolean(saving)} aria-label={`Deactivate ${member.name}`} onClick={() => setConfirming(member.user_id)}>
                            Deactivate
                          </Button>
                        ) : (
                          <Button variant="secondary" disabled={Boolean(saving)} aria-label={`Reactivate ${member.name}`} onClick={() => void save(member, { active: true })}>
                            Reactivate
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  {confirming === member.user_id ? (
                    <p className="text-[13px] text-ink-2">This removes {member.name}’s access to the workspace. It does not revoke a wallet on-chain.</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex items-start gap-2.5 border-t border-line pt-3">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden="true" />
          <p className="text-[11.5px] leading-5 text-ink-3">
            Only an owner can change another admin’s access. Revoke signing authority on-chain before changing access for an authorised wallet.
          </p>
        </div>
      </div>
      <div className="border-t border-line p-5">
        <InvitationSection orgId={org.id} scope={{ kind: 'member', roles: inviteRoles }} canIssue={inviteRoles.length > 0} />
      </div>
    </Card>
  );
}

function ChainSection({ org, me }: { org: Organization; me: Me }) {
  const manage = canManage(org.role);
  const registered = chainRegistered(org);
  const diagnostics = useQuery({
    queryKey: ['chain-diagnostics', org.id],
    queryFn: () => chainDiagnostics(org.id),
    enabled: manage
  });

  return (
    <Card>
      <CardHeader title="Chain record" description="The organisation's on-chain identity and indexer health." />
      <div className="p-5">
        <Details>
          <Detail label="Registration">
            {registered ? <Badge tone="success">Registered</Badge> : <Badge tone="warning">Not registered</Badge>}
          </Detail>
          <Detail label="Chain revision">{org.chain_revision}</Detail>
          {registered && org.chain_key ? (
            <Detail label="Chain key">
              <span className="flex items-center gap-1">
                <Mono title={org.chain_key} className="break-all">
                  {truncateMiddle(org.chain_key, 14, 8)}
                </Mono>
                <CopyButton value={org.chain_key} label="Copy chain key" />
              </span>
            </Detail>
          ) : null}
          {org.sync_conflict ? (
            <Detail label="Conflict">
              <span className="inline-flex items-center gap-1.5 text-danger">
                <CircleAlert className="size-3.5" aria-hidden="true" />
                Paused for reconciliation
              </span>
            </Detail>
          ) : null}
        </Details>

        {!registered && org.role !== 'owner' ? (
          <p className="mt-3 border-t border-line pt-3 text-[11.5px] leading-5 text-ink-2">The organisation owner must finish signing setup before approvals can be confirmed.</p>
        ) : null}
        <SupplierPromotionControls org={org} me={me} />

        {manage ? (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-[11.5px] font-medium text-ink-2">Network health</p>
            {diagnostics.isPending ? (
              <div className="mt-2 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : diagnostics.isError ? (
              <p className="mt-2 text-[11.5px] leading-5 text-ink-3">Network diagnostics are unavailable right now.</p>
            ) : diagnostics.data ? (
              <div className="mt-2 space-y-3">
                <div className="text-[11.5px] leading-5 text-ink-2">
                  <p>
                    Chain <Mono>{diagnostics.data.chainId}</Mono>
                  </p>
                  <p className="break-all">
                    Realm <Mono title={diagnostics.data.realm}>{truncateMiddle(diagnostics.data.realm, 20, 8)}</Mono>
                  </p>
                </div>
                {diagnostics.data.cursor ? (
                  <div className="rounded-md border border-line bg-canvas px-3 py-2.5 text-[11.5px] leading-5 text-ink-2">
                    <p className="flex items-center justify-between gap-3">
                      <span>Indexer lag</span>
                      <span className={diagnostics.data.cursor.lag_blocks > 0 ? 'font-medium text-warning' : 'font-medium text-success'}>
                        {diagnostics.data.cursor.lag_blocks} blocks
                      </span>
                    </p>
                    <p className="mt-1 flex items-center justify-between gap-3">
                      <span>Last block</span>
                      <span>{relativeTime(diagnostics.data.cursor.last_block_at)}</span>
                    </p>
                    {diagnostics.data.cursor.last_poll_error_at &&
                    (!diagnostics.data.cursor.last_poll_at ||
                      new Date(diagnostics.data.cursor.last_poll_error_at) >
                        new Date(diagnostics.data.cursor.last_poll_at)) ? (
                      <p className="mt-1 text-danger">Last poll failed {relativeTime(diagnostics.data.cursor.last_poll_error_at)}</p>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-[11.5px] text-ink-3">No chain cursor has been recorded yet.</p>
                )}
                {diagnostics.data.intents.length ? (
                  <ul className="space-y-1.5">
                    {diagnostics.data.intents.map((row) => (
                      <li key={row.state} className="flex items-center justify-between gap-3 text-[11.5px]">
                        <IntentBadge value={row.state} />
                        <span className="tabular text-ink-2">{row.count}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11.5px] text-ink-3">No signing intents recorded for this organisation.</p>
                )}
                {Array.isArray(diagnostics.data.conflicts) && diagnostics.data.conflicts.length ? (
                  <p className="text-[11.5px] leading-5 text-danger">
                    {diagnostics.data.conflicts.length} order
                    {diagnostics.data.conflicts.length === 1 ? '' : 's'} paused for reconciliation:{' '}
                    {diagnostics.data.conflicts.map((conflict) => shortId(conflict.id, 8)).join(', ')}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 border-t border-line pt-3 text-[11.5px] leading-5 text-ink-3">
            Only owners, admins and supplier admins can view network diagnostics.
          </p>
        )}
        {diagnostics.data?.cursor?.last_poll_at ? (
          <p className="mt-3 text-[11px] text-ink-3">Checked {formatDateTime(diagnostics.data.cursor.last_poll_at)}</p>
        ) : null}
      </div>
    </Card>
  );
}

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { createInvitation, errorMessage, listInvitations, reissueInvitation, revokeInvitation } from '@/lib/api';
import type { InvitationInput } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { CreatedInvitation, Invitation, InvitationStatus, Organization, Role } from '@/lib/types';
import { ErrorPanel, FormError, Notice } from '@/components/states';
import { roleLabels } from '@/components/status';
import { Badge, Button, CopyButton, Field, Input, Select } from '@/components/ui';
import type { Tone } from '@/components/ui';

const statusStyle: Record<InvitationStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  CLAIMED: { label: 'Claimed', tone: 'success' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  REVOKED: { label: 'Revoked', tone: 'neutral' }
};

function invitationLink(token: string) {
  return `${window.location.origin}/invitations/accept#token=${encodeURIComponent(token)}`;
}

type MemberRole = Exclude<Role, 'owner'>;
type Scope =
  | { kind: 'member'; roles: MemberRole[] }
  | { kind: 'supplier'; orderId?: string }
  | { kind: 'auditor'; orderId: string };
type Revealed = CreatedInvitation & { email: string; replaced?: boolean };

export function teamInviteRoles(org: Organization): MemberRole[] {
  if (org.scoped_order_id) return [];
  if (org.role === 'supplier_admin') return org.mode === 'buyer' ? [] : ['supplier_operator'];
  if (org.role !== 'owner' && org.role !== 'admin') return [];
  const roles: MemberRole[] = [];
  if (org.mode !== 'supplier') {
    if (org.role === 'owner') roles.push('admin');
    roles.push('purchasing', 'receiver', 'finance');
  }
  if (org.mode !== 'buyer') roles.push('supplier_admin', 'supplier_operator');
  return roles;
}

/** Tokens only live in this mounted panel, never in the invitation query cache. */
function OneTimeLink({ invitation, onDismiss }: { invitation: Revealed; onDismiss: () => void }) {
  const url = invitationLink(invitation.token);
  return (
    <Notice tone="success" title={<span role="status">{invitation.replaced ? 'Link replaced' : 'Invitation created'}</span>}>
      <p className="wrap-anywhere">Only {invitation.email} can use this link. Copy it before leaving this page.</p>
      <p className="mt-1">Expires {formatDateTime(invitation.expiresAt)}.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code translate="no" className="w-full min-w-0 rounded border border-line bg-surface p-2 font-mono text-xs break-all text-ink" data-invitation-link>
          {url}
        </code>
        <CopyButton value={url} label="Copy invitation link" className="size-11 sm:size-8" />
        <Button variant="ghost" onClick={onDismiss}>Hide link</Button>
      </div>
      {invitation.delivery === 'UNAVAILABLE' ? (
        <p className="mt-2 text-ink">The email could not be sent. Share the copied link with the recipient directly.</p>
      ) : invitation.delivery === 'SENT' ? (
        <p className="mt-2">Email accepted for delivery.</p>
      ) : null}
    </Notice>
  );
}

export function InvitationSection({ orgId, scope, canIssue = true }: { orgId: string; scope: Scope; canIssue?: boolean }) {
  const client = useQueryClient();
  const headingId = useId();
  const emailId = useId();
  const historyKey = ['invitations', orgId];
  const invitations = useInfiniteQuery({
    queryKey: historyKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listInvitations(orgId, { after: pageParam, limit: 30 }),
    getNextPageParam: (lastPage) => (lastPage.length === 30 ? lastPage.at(-1)?.id : undefined)
  });
  const [opened, setOpened] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole | ''>('');
  const [hours, setHours] = useState('72');
  const [sendEmail, setSendEmail] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ id: string; action: 'replace' | 'revoke' } | null>(null);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [updated, setUpdated] = useState('');

  const orderId = scope.kind === 'member' ? null : scope.orderId ?? null;
  const rows = (invitations.data?.pages.flat() ?? []).filter(
    (invitation) => invitation.kind === scope.kind && invitation.order_id === orderId
  );
  const selectedRole = scope.kind === 'member' ? (role && scope.roles.includes(role) ? role : scope.roles[0]) : undefined;
  const actionLabel = `Invite ${scope.kind === 'auditor' ? 'auditor' : scope.kind === 'supplier' ? 'supplier' : 'member'}`;
  const refreshHistory = () => {
    void client.invalidateQueries({ queryKey: historyKey });
    if (orderId) void client.invalidateQueries({ queryKey: ['activity', orderId] });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !canIssue) return;
    setError('');
    setUpdated('');
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setEmailError('Enter a valid email address.');
      document.getElementById(emailId)?.focus();
      return;
    }
    const common = { email: address, hours: Number(hours), sendEmail };
    let input: InvitationInput;
    if (scope.kind === 'member') {
      if (!selectedRole) return;
      input = { ...common, kind: 'member', role: selectedRole };
    } else if (scope.kind === 'auditor') {
      input = { ...common, kind: 'auditor', orderId: scope.orderId };
    } else {
      input = { ...common, kind: 'supplier', orderId: scope.orderId };
    }
    setBusy('create');
    try {
      const created = await createInvitation(orgId, input);
      setRevealed({ ...created, email: address });
      setEmail('');
      refreshHistory();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setBusy(null);
    }
  };

  const changeLink = async (invitation: Invitation, action: 'replace' | 'revoke') => {
    if (busy) return;
    setError('');
    setUpdated('');
    setBusy(invitation.id);
    try {
      if (action === 'replace') {
        const created = await reissueInvitation(orgId, invitation.id, { hours: 72 });
        setRevealed({ ...created, email: invitation.email, replaced: true });
      } else {
        await revokeInvitation(orgId, invitation.id);
        setRevealed((current) => current?.id === invitation.id ? null : current);
        setUpdated('Invitation revoked. Its link no longer works.');
      }
      setConfirming(null);
      refreshHistory();
    } catch (changeError) {
      setError(errorMessage(changeError));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold text-ink">Invitations</h3>
        {canIssue ? (
          <Button
            variant={opened ? 'ghost' : 'primary'}
            disabled={Boolean(busy)}
            aria-expanded={opened}
            onClick={() => { setOpened(!opened); setError(''); }}
          >
            {opened ? 'Close form' : actionLabel}
          </Button>
        ) : null}
      </div>
      <FormError>{error}</FormError>
      {opened && canIssue ? (
        <form noValidate onSubmit={submit} className="rounded-md border border-line bg-canvas p-4">
          <fieldset disabled={Boolean(busy)} className="grid min-w-0 gap-4">
            <legend className="sr-only">{actionLabel}</legend>
            <Field label="Recipient email" hint="The recipient must verify this address to claim the invitation." error={emailError}>
              <Input
                id={emailId}
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                maxLength={254}
                required
                value={email}
                onChange={(event) => { setEmail(event.target.value); setEmailError(''); }}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {scope.kind === 'member' ? (
                <Field label="Workspace role">
                  <Select name="role" value={selectedRole} onChange={(event) => setRole(event.target.value as MemberRole)}>
                    {scope.roles.map((option) => <option key={option} value={option}>{roleLabels[option]}</option>)}
                  </Select>
                </Field>
              ) : null}
              <Field label="Expires in">
                <Select name="hours" value={hours} onChange={(event) => setHours(event.target.value)}>
                  <option value="24">24 hours</option>
                  <option value="72">3 days</option>
                  <option value="168">7 days</option>
                </Select>
              </Field>
            </div>
            <label className="flex min-h-11 items-center gap-3 text-[13px] text-ink sm:min-h-8">
              <input name="sendEmail" type="checkbox" checked={sendEmail} onChange={(event) => setSendEmail(event.target.checked)} className="size-4 accent-primary" />
              Email the invitation (optional)
            </label>
            <Button type="submit" variant="primary" loading={busy === 'create'} className="sm:justify-self-start">Create invitation</Button>
          </fieldset>
        </form>
      ) : null}
      {revealed ? <OneTimeLink key={revealed.token} invitation={revealed} onDismiss={() => setRevealed(null)} /> : null}
      {updated ? <p role="status" className="text-sm text-ink-2">{updated}</p> : null}
      {invitations.isPending ? (
        <p role="status" className="text-[13px] text-ink-2">Loading invitations…</p>
      ) : invitations.isError && !invitations.data ? (
        <ErrorPanel error={invitations.error} onRetry={() => void invitations.refetch()} />
      ) : rows.length === 0 ? (
        <p className="text-[13px] text-ink-2">{invitations.hasNextPage ? 'No invitations in this scope on the pages loaded.' : 'No invitations in this scope yet.'}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((invitation) => {
            const status = statusStyle[invitation.status];
            const pending = invitation.status === 'PENDING' || invitation.status === 'EXPIRED';
            const action = confirming?.id === invitation.id ? confirming.action : null;
            return (
              <li key={invitation.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <p className="min-w-0 flex-1 text-[13px] leading-5 font-medium break-all text-ink">{invitation.email}</p>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-3">
                  {invitation.invited_role ? <span>{roleLabels[invitation.invited_role]}</span> : null}
                  {pending ? <span>{invitation.status === 'EXPIRED' ? 'Expired' : 'Expires'} {formatDateTime(invitation.expires_at)}</span> : null}
                  {invitation.last_sent_at ? <span>Emailed {formatDateTime(invitation.last_sent_at)}</span> : <span>Not emailed</span>}
                </div>
                {pending ? (
                  <div className="flex flex-wrap gap-2">
                    {action ? (
                      <>
                        <p className="w-full text-[13px] leading-5 text-ink-2">
                          {action === 'replace' ? 'The old link will stop working. The new link lasts 3 days and is not emailed.' : 'The recipient will no longer be able to claim this invitation.'}
                        </p>
                        <Button variant={action === 'revoke' ? 'danger' : 'secondary'} loading={busy === invitation.id} disabled={Boolean(busy)} onClick={() => void changeLink(invitation, action)}>
                          {action === 'replace' ? 'Confirm replacement' : 'Confirm revoke'}
                        </Button>
                        <Button variant="ghost" disabled={Boolean(busy)} onClick={() => setConfirming(null)}>Cancel</Button>
                      </>
                    ) : (
                      <>
                        {canIssue ? <Button variant="ghost" disabled={Boolean(busy)} aria-label={`Replace link for ${invitation.email}`} onClick={() => setConfirming({ id: invitation.id, action: 'replace' })}>Replace link</Button> : null}
                        <Button variant="ghost" disabled={Boolean(busy)} aria-label={`Revoke invitation for ${invitation.email}`} onClick={() => setConfirming({ id: invitation.id, action: 'revoke' })}>Revoke</Button>
                      </>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {invitations.hasNextPage ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button loading={invitations.isFetchingNextPage} disabled={invitations.isFetching} onClick={() => void invitations.fetchNextPage()}>Load more invitations</Button>
          {invitations.isFetchNextPageError ? <p className="text-xs text-danger" role="alert">Could not load more invitations. Try again.</p> : null}
        </div>
      ) : null}
    </section>
  );
}

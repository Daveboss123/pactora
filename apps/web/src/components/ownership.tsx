import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { truncateMiddle } from '@/lib/format';
import { chainRegistered, listSignatories } from '@/lib/signing';
import type { OrganizationAction } from '@/lib/signing';
import type { Me, Organization } from '@/lib/types';
import { SigningWalletField, usePrepareSigning, useSigningWallet } from './prepare-signing';
import { ErrorPanel, FormError, Notice } from './states';
import { Badge, Button, Card, CardHeader, Field, Select } from './ui';

export function OwnershipSection({ org, me }: { org: Organization; me: Me }) {
  const signatories = useQuery({ queryKey: ['signatories', org.id], queryFn: () => listSignatories(org.id) });
  const { prepare, busy, error } = usePrepareSigning();
  const ownerWallets = useSigningWallet(me.wallets.filter((wallet) =>
    (signatories.data ?? []).some((row) => row.id === wallet.id && row.user_id === me.id && row.active && row.signer_role === 'owner')));
  const [nominee, setNominee] = useState('');
  const [recovery, setRecovery] = useState('');
  const rows = signatories.data ?? [];
  const mine = new Set(me.wallets.map((wallet) => wallet.id));
  const pending = org.next_owner_binding_id ?? null;
  const pendingRow = rows.find((row) => row.id === pending);
  const recoveryRow = rows.find((row) => row.id === org.recovery_binding_id);
  const acceptMine = pending ? me.wallets.find((wallet) => wallet.id === pending) : undefined;
  const recoverMine = org.recovery_binding_id ? me.wallets.find((wallet) => wallet.id === org.recovery_binding_id) : undefined;
  const candidates = rows.filter((row) => row.user_id !== me.id && row.id !== org.recovery_binding_id);
  const recoveryOptions = rows.filter((row) => row.user_id === me.id && !row.active && row.id !== pending);
  const authorised = Boolean(ownerWallets.address) && chainRegistered(org) && !org.sync_conflict;

  const run = (input: OrganizationAction) => prepare({ scope: 'organization', orgId: org.id, input });

  return (
    <Card>
      <CardHeader title="Ownership and recovery" description="The owner wallet can nominate a successor, and bind a second wallet that can restore control if the owner wallet is lost. Both steps are signed and recorded on the network." />
      <div className="flex flex-col gap-5 p-5">
        <FormError>{error}</FormError>
        {signatories.isPending ? <p role="status" className="text-sm text-ink-2">Loading organisation wallets…</p> : signatories.isError ? (
          <ErrorPanel error={signatories.error} onRetry={() => void signatories.refetch()} />
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <p className="text-[13px] font-medium text-ink">Owner rotation</p>
              {pending ? (
                <div className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] text-ink">Nominated owner</p>
                      <code translate="no" className="block break-all text-xs text-ink-2">
                        {pendingRow ? truncateMiddle(pendingRow.address, 18, 10) : acceptMine ? truncateMiddle(acceptMine.address, 18, 10) : 'A wallet on this organisation'}
                      </code>
                    </div>
                    <Badge tone="warning">Awaiting acceptance</Badge>
                  </div>
                  {acceptMine ? <Button variant="primary" loading={busy} disabled={busy || !chainRegistered(org)} onClick={() => void run({
                    kind: 'accept_owner', wallet: acceptMine.address, revision: org.chain_revision
                  })}>Review accepting ownership</Button> : null}
                  {authorised && ownerWallets.address ? <Button variant="ghost" disabled={busy} onClick={() => void run({
                    kind: 'cancel_owner', wallet: ownerWallets.address, revision: org.chain_revision
                  })}>Review cancelling nomination</Button> : null}
                  <p className="text-xs leading-5 text-ink-2">Only the nominated wallet can accept. The current owner keeps authority until then.</p>
                </div>
              ) : authorised && ownerWallets.address ? (
                <div className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-3">
                  <div className="max-w-sm"><SigningWalletField {...ownerWallets} disabled={busy} /></div>
                  <Field label="Nominated owner wallet" hint="A verified wallet belonging to another active member.">
                    <Select value={nominee} onChange={(event) => setNominee(event.target.value)}>
                      <option value="">Choose a member wallet</option>
                      {candidates.map((row) => <option key={row.id} value={row.id}>{truncateMiddle(row.address, 14, 8)}{row.active ? ' · authorised' : ''}</option>)}
                    </Select>
                  </Field>
                  <Button variant="primary" disabled={busy || !nominee} loading={busy} onClick={() => void run({
                    kind: 'propose_owner', wallet: ownerWallets.address, revision: org.chain_revision, bindingId: nominee
                  })}>Review owner nomination</Button>
                </div>
              ) : <Notice tone="neutral">Only the organisation owner can nominate a successor. Sign in with the owner’s authorised wallet to change this.</Notice>}
            </div>

            <div className="flex flex-col gap-2 border-t border-line pt-5">
              <p className="text-[13px] font-medium text-ink">Recovery wallet</p>
              {org.recovery_binding_id ? (
                <div className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] text-ink">Designated recovery wallet</p>
                      <code translate="no" className="block break-all text-xs text-ink-2">
                        {recoveryRow ? truncateMiddle(recoveryRow.address, 18, 10) : recoverMine ? truncateMiddle(recoverMine.address, 18, 10) : 'A wallet on this organisation'}
                      </code>
                    </div>
                    <Badge tone="neutral">Bound</Badge>
                  </div>
                  {recoverMine ? <Button variant="primary" loading={busy} disabled={busy} onClick={() => void run({
                    kind: 'recover_owner', wallet: recoverMine.address, revision: org.chain_revision
                  })}>Review recovering ownership</Button> : null}
                  {authorised && ownerWallets.address ? <Button variant="ghost" disabled={busy} onClick={() => void run({
                    kind: 'set_recovery', wallet: ownerWallets.address, revision: org.chain_revision, bindingId: null
                  })}>Review clearing recovery wallet</Button> : null}
                  <p className="text-xs leading-5 text-ink-2">Recovery restores the bound wallet as owner. It is not a support override: only the designated wallet can sign it.</p>
                </div>
              ) : authorised && ownerWallets.address ? (
                <div className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-3">
                  <Field label="Recovery wallet" hint="Your own linked wallet that does not currently hold signing authority.">
                    <Select value={recovery} onChange={(event) => setRecovery(event.target.value)}>
                      <option value="">Choose your spare wallet</option>
                      {recoveryOptions.map((row) => <option key={row.id} value={row.id}>{truncateMiddle(row.address, 14, 8)}</option>)}
                    </Select>
                  </Field>
                  {recoveryOptions.length ? null : <p className="text-xs leading-5 text-ink-2">Link a second wallet in Signing wallets, then return here to bind it. It must not already hold signing authority.</p>}
                  <Button variant="primary" disabled={busy || !recovery} loading={busy} onClick={() => void run({
                    kind: 'set_recovery', wallet: ownerWallets.address, revision: org.chain_revision, bindingId: recovery
                  })}>Review recovery designation</Button>
                </div>
              ) : <p className="text-sm text-ink-2">No recovery wallet is bound for this organisation.</p>}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

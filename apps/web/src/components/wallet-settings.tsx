import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ApiError, errorMessage, listMembers, unlinkWallet } from '@/lib/api';
import { adenaAvailable, adenaDownload, connectAdena, readAdenaAccount } from '@/lib/adena';
import { truncateMiddle } from '@/lib/format';
import { chainRegistered, listSignatories } from '@/lib/signing';
import type { Me, Organization, WalletBinding } from '@/lib/types';
import { useWorkspace } from './app-shell';
import { SigningWalletField, usePrepareSigning, useSigningWallet } from './prepare-signing';
import { ErrorPanel, FormError, Notice } from './states';
import { roleLabels } from './status';
import { Badge, Button, Card, CardHeader, Field, Select } from './ui';

export function WalletLinkControls({ me }: { me: Me }) {
  const { prepare, busy, error } = usePrepareSigning();
  const [address, setAddress] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const connectedBinding = me.wallets.find((wallet) => wallet.address === address && wallet.active);

  const connect = async (readOnly: boolean) => {
    setConnecting(true);
    setConnectionError('');
    try {
      const account = readOnly ? await readAdenaAccount() : await connectAdena();
      setAddress(account.address);
      return account.address;
    } catch (failure) {
      setAddress('');
      setConnectionError(errorMessage(failure));
    } finally { setConnecting(false); }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <FormError>{connectionError || error}</FormError>
      {adenaAvailable() ? (
        <>
          {address ? <p role="status" className="text-[13px] leading-5 text-ink-2">{connectedBinding ? 'Selected wallet is linked: ' : 'Selected wallet: '}<code className="break-all" translate="no">{address}</code></p> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} loading={connecting} onClick={() => void connect(false)}>{address ? 'Check Adena wallet' : 'Connect Adena'}</Button>
            {address && !connectedBinding ? <Button variant="primary" disabled={connecting} loading={busy} onClick={async () => {
              const selected = await connect(true);
              if (!selected) return;
              if (selected !== address) { setConnectionError('Adena switched accounts. Check the new address before linking it.'); return; }
              await prepare({ scope: 'wallet', address: selected });
            }}>Review wallet link</Button> : null}
          </div>
        </>
      ) : <a href={adenaDownload} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center self-start rounded-md text-[13px] font-medium text-primary hover:text-primary-strong">Get Adena to link a wallet</a>}
      <Link to="/app/signing" className="inline-flex min-h-11 items-center self-start rounded-md text-[13px] font-medium text-primary hover:text-primary-strong sm:min-h-8">Signing requests</Link>
    </div>
  );
}

export function UnlinkWalletControl({ wallet }: { wallet: WalletBinding }) {
  const { refresh } = useWorkspace();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!wallet.active) return null;
  return (
    <div className="w-full">
      {confirm ? <div className="flex flex-col gap-2 rounded-md bg-canvas p-3">
        <p className="text-xs leading-5 text-ink-2">This removes the link from your Pactora account, not just this organisation. You can choose a different linked wallet without unlinking this one.</p>
        <FormError>{error}</FormError>
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" loading={busy} onClick={async () => {
            setBusy(true); setError('');
            try { await unlinkWallet(wallet.id); await refresh(); setConfirm(false); }
            catch (failure) {
              setError(failure instanceof ApiError && failure.code === 'WALLET_IN_USE'
                ? 'Can’t unlink this wallet yet. It may still hold signing or ownership authority in a workspace, or be tied to a request that hasn’t expired. Retiring a request doesn’t remove confirmed authority. To use a different wallet, leave this one linked and select the other wallet instead.'
                : errorMessage(failure));
            }
            finally { setBusy(false); }
          }}>Confirm unlink</Button>
          <Button variant="ghost" disabled={busy} onClick={() => { setConfirm(false); setError(''); }}>Cancel</Button>
        </div>
      </div> : <Button variant="ghost" onClick={() => setConfirm(true)} aria-label={`Unlink wallet ${wallet.address}`}>Unlink</Button>}
    </div>
  );
}

export function SupplierPromotionControls({ org, me }: { org: Organization; me: Me }) {
  const { prepare, busy, error } = usePrepareSigning();
  const choice = useSigningWallet(me.wallets);
  if (org.role !== 'owner' || org.sync_conflict || !chainRegistered(org) || !org.scoped_order_id) return null;

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
      <FormError>{error}</FormError>
      {choice.address ? <>
        <SigningWalletField {...choice} disabled={busy} />
        <Button variant="primary" loading={busy} onClick={() => void prepare({
          scope: 'organization', orgId: org.id,
          input: { kind: 'promote_supplier', revision: org.chain_revision, wallet: choice.address }
        })}>Review full supplier access</Button>
      </> : <p className="text-[13px] leading-5 text-ink-2">Link a wallet above before changing the workspace scope.</p>}
    </div>
  );
}

export function SignatoriesSection({ org, me }: { org: Organization; me: Me }) {
  const signatories = useQuery({ queryKey: ['signatories', org.id], queryFn: () => listSignatories(org.id) });
  const members = useQuery({ queryKey: ['members', org.id], queryFn: () => listMembers(org.id) });
  const { prepare, busy, error } = usePrepareSigning();
  const [confirming, setConfirming] = useState<string | null>(null);
  const ownSigners = (signatories.data ?? []).filter((row) => row.user_id === me.id && row.active && row.signer_role === org.role);
  const choice = useSigningWallet(me.wallets.filter((wallet) => ownSigners.some((row) => row.id === wallet.id)));
  const canEdit = !org.sync_conflict && (org.role === 'owner' || (org.role === 'supplier_admin' && org.mode !== 'buyer'));

  return (
    <Card>
      <CardHeader title="Organisation signatories" description="Workspace membership and a verified wallet are not enough to sign. The right wallet role must also be confirmed on the network." />
      <div className="flex flex-col gap-4 p-5">
        <FormError>{error}</FormError>
        {signatories.isPending ? <p role="status" className="text-sm text-ink-2">Loading signatories…</p> : signatories.isError ? (
          <ErrorPanel error={signatories.error} onRetry={() => void signatories.refetch()} />
        ) : (
          <>
            {canEdit && choice.address ? <div className="max-w-sm"><SigningWalletField {...choice} disabled={busy} /></div> : null}
            {canEdit && !choice.address ? <Notice tone="neutral">Use your authorised organisation wallet to change signing permissions.</Notice> : null}
            {!signatories.data.length ? <p className="text-sm text-ink-2">No verified member wallets are linked.</p> : (
              <ul className="divide-y divide-line">
                {signatories.data.map((row) => {
                  const name = members.data?.find((member) => member.user_id === row.user_id)?.name ?? 'Verified member';
                  const role = row.role;
                  const manageable = canEdit && choice.address && choice.address !== row.address && role !== 'owner' &&
                    (org.role === 'owner' || (['supplier_operator', 'auditor'].includes(role) && (!row.active || ['supplier_operator', 'auditor'].includes(row.signer_role ?? ''))));
                  const revoke = Boolean(row.active);
                  return (
                    <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium wrap-anywhere text-ink">{name}</p>
                        <code translate="no" className="block break-all text-xs text-ink-2">{truncateMiddle(row.address, 16, 8)}</code>
                      </div>
                      <Badge tone={revoke ? 'success' : 'neutral'}>{revoke && row.signer_role ? roleLabels[row.signer_role] : 'Not authorised'}</Badge>
                      {manageable ? (
                        <Button variant="secondary" disabled={busy} onClick={() => setConfirming(row.id)}>{revoke ? 'Review revocation' : 'Review authorisation'}</Button>
                      ) : null}
                      {manageable && confirming === row.id ? (
                        <div className="flex w-full flex-wrap gap-2 rounded-md border border-line bg-canvas p-3">
                          <p className="w-full text-xs leading-5 text-ink-2">{revoke ? 'This removes the wallet’s signing authority, not the member’s workspace access.' : `This grants the wallet the ${roleLabels[role]} signing role.`}</p>
                          <Button variant="primary" loading={busy} onClick={() => {
                            void prepare({ scope: 'organization', orgId: org.id, input: { kind: 'set_wallet', revision: org.chain_revision, wallet: choice.address, bindingId: row.id, role: revoke ? 'none' : role } });
                          }}>Review signature</Button>
                          <Button variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>Cancel</Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

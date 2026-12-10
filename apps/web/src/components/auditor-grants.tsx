import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, listOrderAuditors, revokeOrderAuditor } from '@/lib/api';
import { shortId } from '@/lib/format';
import { Badge, Button } from './ui';
import { ErrorPanel, FormError } from './states';

export function AuditorGrants({ orderId, orgId }: { orderId: string; orgId: string }) {
  const client = useQueryClient();
  const grants = useQuery({ queryKey: ['auditors', orderId, orgId], queryFn: () => listOrderAuditors(orderId, orgId) });
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const revoke = async (userId: string) => {
    setBusy(userId); setError('');
    try {
      await revokeOrderAuditor(orderId, userId, orgId);
      await client.invalidateQueries({ queryKey: ['auditors', orderId, orgId] });
      await client.invalidateQueries({ queryKey: ['activity', orderId] });
      await client.invalidateQueries({ queryKey: ['invitations'] });
      setConfirming(null);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(null); }
  };

  if (grants.isPending) return <p role="status" className="text-sm text-ink-2">Loading auditor access…</p>;
  if (grants.isError) return <ErrorPanel error={grants.error} onRetry={() => void grants.refetch()} />;
  const active = grants.data.filter((grant) => grant.active);
  if (!active.length) return <p className="text-sm text-ink-2">No auditor has claimed access to this order.</p>;

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4">
      <div>
        <h3 className="text-sm font-semibold text-ink">Auditor access</h3>
        <p className="mt-1 text-[13px] text-ink-2">Revoking access removes this auditor’s read-only view of the order and its shared evidence.</p>
      </div>
      <FormError>{error}</FormError>
      <ul className="divide-y divide-line">
        {active.map((grant) => (
          <li key={grant.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-ink">Auditor</p>
              <code translate="no" className="block break-all text-xs text-ink-2">Account {shortId(grant.user_id)}</code>
            </div>
            <Badge tone="success">Read-only access</Badge>
            {confirming === grant.user_id ? (
              <div className="flex w-full flex-wrap gap-2 rounded-md border border-line bg-canvas p-3">
                <p className="w-full text-xs leading-5 text-ink-2">The auditor loses access immediately and cannot reopen this order without a new invitation.</p>
                <Button variant="danger" loading={busy === grant.user_id} onClick={() => void revoke(grant.user_id)}>Confirm revoke</Button>
                <Button variant="ghost" disabled={Boolean(busy)} onClick={() => { setConfirming(null); setError(''); }}>Cancel</Button>
              </div>
            ) : <Button variant="secondary" disabled={Boolean(busy)} onClick={() => { setConfirming(grant.user_id); setError(''); }} aria-label={`Revoke access for auditor ${shortId(grant.user_id)}`}>Revoke access</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

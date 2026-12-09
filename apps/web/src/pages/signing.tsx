import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { adenaAvailable, adenaDownload, connectAdena, prepareAdenaBroadcast } from '@/lib/adena';
import { ApiError, errorMessage, getOrder } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { attemptedHere, clearWalletAttempt, getSigningIntent, isFinalIntent, listSigningIntents, markWalletAttempt, reportTransaction, retireSigningIntent, signingActions, signingAllowed, wireNames } from '@/lib/signing';
import { useWorkspace } from '@/components/app-shell';
import { Detail, Details, ErrorPanel, FormError, Notice, PageHeader, useDocumentTitle } from '@/components/states';
import { IntentBadge, modeLabels } from '@/components/status';
import { Badge, Button, Card, CardHeader, CopyButton } from '@/components/ui';
import type { SigningIntent } from '@/lib/signing';

const textLink = 'inline-flex min-h-11 items-center self-start rounded-md text-[13px] font-medium text-primary hover:text-primary-strong';

export function SigningHistoryPage() {
  useDocumentTitle('Signing requests');
  const { organizations } = useWorkspace();
  const workspaceById = new Map(organizations.map((org) => [org.id, org]));
  const requests = useInfiniteQuery({
    queryKey: ['signing-intents'], queryFn: ({ pageParam }) => listSigningIntents({ after: pageParam, limit: 30 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.length === 30 ? page.at(-1)?.id : undefined
  });
  const rows = requests.data?.pages.flat() ?? [];
  return (
    <div className="flex flex-col gap-5">
      <Link to="/app/settings" className={textLink}>Back to Settings</Link>
      <PageHeader title="Signing requests" description="Return to a pending approval or check an earlier request. These records only show your own requests." />
      {requests.isPending ? <p role="status" className="text-sm text-ink-2">Loading signing requests…</p> : requests.isError && !requests.data ? (
        <ErrorPanel error={requests.error} onRetry={() => void requests.refetch()} />
      ) : (
        <Card>
          {rows.length ? <ul className="divide-y divide-line">{rows.map((intent) => {
            const org = intent.preview.organizationId ? workspaceById.get(intent.preview.organizationId) : undefined;
            const scope = org ? `${org.profile.name} · ${modeLabels[org.mode]}` : intent.preview.organizationId ? 'Organisation request' : 'Account wallet link';
            return (
              <li key={intent.id}>
                <Link to={`/app/signing/${intent.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md px-5 py-3 hover:bg-surface-2">
                  <span className="min-w-0 text-sm font-medium wrap-anywhere text-ink">
                    {signingActions[intent.preview.action]?.label ?? intent.preview.action}
                    <span className="mt-0.5 block text-xs font-normal text-ink-2">{scope}{intent.preview.orderId ? ` · Order ${intent.preview.orderId.slice(0, 8)}` : ''}</span>
                    <span className="mt-0.5 block text-xs font-normal text-ink-2">Wallet ending in <code>{intent.signing.signer.slice(-8)}</code> · Deadline {formatDateTime(intent.signUntil)}</span>
                  </span>
                  <SigningRequestBadge intent={intent} />
                </Link>
              </li>
            );
          })}</ul> : <p className="p-5 text-sm text-ink-2">No signing requests yet.</p>}
        </Card>
      )}
      {requests.hasNextPage ? <Button className="self-start" loading={requests.isFetchingNextPage} disabled={requests.isFetching} onClick={() => void requests.fetchNextPage()}>Load more requests</Button> : null}
      {requests.isFetchNextPageError ? <FormError>Couldn’t load more requests. Try again.</FormError> : null}
    </div>
  );
}

function SigningRequestBadge({ intent }: { intent: SigningIntent }) {
  return intent.retireRequestedAt && intent.status === 'AWAITING_SIGNATURE'
    ? <Badge tone="neutral">Retired · waiting for expiry</Badge>
    : <IntentBadge value={intent.status} />;
}

export function SigningReviewPage() {
  const { id = '' } = useParams();
  return <SigningReview key={id} id={id} />;
}

function SigningReview({ id }: { id: string }) {
  useDocumentTitle('Signing review');
  const { organizations, switchOrg } = useWorkspace();
  const client = useQueryClient();
  const requestKey = ['signing-intent', id];
  const request = useQuery({
    queryKey: requestKey, queryFn: () => getSigningIntent(id), staleTime: 0,
    refetchInterval: (query) => {
      const { data, error } = query.state;
      if ((data && isFinalIntent(data)) || (error instanceof ApiError && [401, 403, 404].includes(error.status))) return false;
      return 3000;
    }
  });
  const intent = request.data;
  const orderId = intent?.preview.orderId;
  const organizationId = intent?.preview.organizationId;
  const org = organizations.find((row) => row.id === organizationId);
  const order = useQuery({
    queryKey: ['order', organizationId, orderId], queryFn: () => getOrder(orderId!, organizationId ?? undefined), enabled: Boolean(orderId)
  });
  const [busy, setBusy] = useState<'connect' | 'sign' | 'retire' | null>(null);
  const inFlight = useRef(false);
  const [attempted, setAttempted] = useState(() => attemptedHere(id));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [confirmRetire, setConfirmRetire] = useState(false);
  const [connected, setConnected] = useState(false);
  const status = intent?.status;
  const rpc = intent?.signing.rpc;
  const chainId = intent?.signing.chainId;

  useEffect(() => {
    if (!rpc || !chainId) return;
    const metadata = Object.entries({ 'gnoconnect:rpc': rpc, 'gnoconnect:chainid': chainId, 'gnoconnect:txdomains': 'auto' })
      .map(([name, content]) => {
        const meta = document.createElement('meta');
        meta.name = name;
        meta.content = content;
        document.head.append(meta);
        return meta;
      });
    return () => metadata.forEach((meta) => meta.remove());
  }, [rpc, chainId]);

  useEffect(() => {
    if (status === 'CONFIRMED' || status === 'EXPIRED') clearWalletAttempt(id);
    if (status === 'EXPIRED') void client.invalidateQueries({ queryKey: ['signing-intents'] });
    if (status !== 'CONFIRMED') return;
    const keys: unknown[][] = [['me'], ['organizations'], ['signing-intents']];
    if (organizationId) keys.push(['chain-diagnostics', organizationId], ['signatories', organizationId], ['orders', organizationId], ['work-queue', organizationId], ['organization', organizationId]);
    if (orderId) keys.push(['order', organizationId, orderId], ['receipts', orderId], ['activity', orderId], ['reconciliations', orderId], ['invoices', orderId], ['shipments', orderId], ['discrepancies', orderId], ['discrepancy'], ['documents', orderId], ['notifications']);
    for (const queryKey of keys) void client.invalidateQueries({ queryKey });
  }, [status, id, orderId, organizationId, client]);

  const run = async (action: 'connect' | 'sign' | 'retire') => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(action);
    setError('');
    setNote('');
    try {
      if (action === 'connect') {
        await connectAdena();
        setConnected(true);
        return;
      }
      const latest = await getSigningIntent(id);
      client.setQueryData(requestKey, latest);
      if (!signingAllowed(latest) || attemptedHere(id)) throw new Error('This request is no longer available to sign or retire. Check its current status.');
      if (action === 'retire') {
        client.setQueryData(requestKey, await retireSigningIntent(id));
        void client.invalidateQueries({ queryKey: ['signing-intents'] });
        setConfirmRetire(false);
        return;
      }
      if (!intent || JSON.stringify(intent.signing) !== JSON.stringify(latest.signing)) throw new Error('Review the updated signing request before continuing.');
      const send = await prepareAdenaBroadcast(latest.signing);
      if (!signingAllowed(latest)) throw new Error('The signing deadline has passed. Wait for the network to check the request.');
      markWalletAttempt(id);
      setAttempted(true);
      const result = await send();
      if (result.state === 'not-broadcast') {
        clearWalletAttempt(id);
        setAttempted(false);
        setNote(result.message);
      } else if (result.state === 'reported') {
        try { await reportTransaction(id, result.hash); }
        catch { setNote('The wallet returned a transaction hash but Pactora could not attach it. The network check is still running. Do not send again.'); }
      } else {
        setNote('Adena did not establish whether it sent the transaction. Do not send it again while Pactora checks the network.');
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      if (action !== 'connect') void request.refetch();
      setBusy(null);
      inFlight.current = false;
    }
  };

  if (request.isPending) return <p className="text-sm text-ink-2" role="status">Loading signing request…</p>;
  if (!intent) return <ErrorPanel error={request.error} onRetry={() => void request.refetch()} />;

  const action = signingActions[intent.preview.action] ?? { label: intent.preview.action, effect: 'Review the expected action before opening your wallet.' };
  const canAct = !request.isError && (!orderId || order.isSuccess) && signingAllowed(intent) && !attempted;
  const operation = intent.preview.action;
  const section = ['receive', 'ack_receipt', 'contest_receipt'].includes(operation) ? '#deliveries'
    : ['raise', 'respond', 'resolve_propose', 'resolve_accept', 'resolve_reject'].includes(operation) ? '#issues' : '';
  const back = orderId ? `/app/orders/${orderId}${section}` : '/app/settings';
  const unresolved = !isFinalIntent(intent) && (attempted || intent.status === 'SUBMITTED' || intent.status === 'UNKNOWN' || intent.status === 'FAILED');

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <Link to={back} className={textLink} onClick={() => { if (org) switchOrg(org.id); }}>{orderId ? 'Back to order' : 'Back to Settings'}</Link>
      <PageHeader title={action.label} description={action.effect} meta={<SigningRequestBadge intent={intent} />} />
      {request.isError ? <FormError>Couldn’t check the latest status. Signing is paused until the server responds.</FormError> : null}
      {intent.status === 'CONFIRMED' ? <Notice tone="success" live title="Confirmed on the network">Pactora verified the transaction and updated the record.</Notice> :
        intent.status === 'EXPIRED' ? <Notice tone="neutral" live title="Signing request expired">The network did not confirm this request before its deadline. {intent.preview.action === 'register' ? 'Go back to Settings and choose the wallet for this organisation.' : 'Return to the record to prepare a new request if needed.'}</Notice> :
          unresolved ? <Notice tone="warning" live title={intent.status === 'FAILED' ? 'Reported transaction did not verify' : 'Waiting for network verification'}>
            Do not sign again. This action won’t change the record unless Pactora confirms it. You can leave this page and return from Signing requests in Settings.
          </Notice> : intent.retireRequestedAt ? <Notice tone="neutral" live title="Request retired">This review no longer accepts signatures. Retirement does not unlink the wallet or cancel a transaction already sent. Wait until Pactora checks the original deadline ({formatDateTime(intent.signUntil)}) and shows a final status before trying again.</Notice> :
            !intent.canSign ? <Notice tone="neutral" live title="Waiting for a status check">The request cannot be signed now. Pactora is checking its deadline and network status.</Notice> : null}
      <FormError>{error}</FormError>
      {note ? <p role="status" className="text-sm text-ink-2">{note}</p> : null}
      <Card>
        <CardHeader title="Review before signing" description="Check the organisation, expected change and wallet. There is no payment amount; Adena shows any network fee separately." />
        <div className="px-5 py-2 wrap-anywhere">
          <Details>
            <Detail label="Acting for">{org?.profile.name ?? organizationId ?? 'Your account'}</Detail>
            {orderId ? <Detail label="Purchase order">{order.data?.reference ?? orderId}</Detail> : null}
            <Detail label="Revision and version">Revision {intent.preview.revision}{intent.preview.version === null ? '' : ` · Version ${intent.preview.version}`}</Detail>
            <Detail label="Commitment"><code translate="no">{intent.preview.commitment ?? 'None'}</code></Detail>
            <Detail label="Wallet address"><code translate="no">{intent.signing.signer}</code></Detail>
            <Detail label="Network and RPC"><code translate="no">{intent.signing.chainId} · {intent.signing.rpc}</code></Detail>
            <Detail label="Realm and function"><code translate="no">{intent.signing.realm} · {intent.signing.function}</code></Detail>
            <Detail label="Signing deadline">{formatDateTime(intent.signUntil)}</Detail>
            {intent.txHash || intent.reportedHash ? <Detail label={intent.status === 'CONFIRMED' ? 'Verified transaction' : 'Reported transaction'}>
              <code translate="no">{intent.txHash ?? intent.reportedHash}</code>
              <CopyButton value={(intent.txHash ?? intent.reportedHash)!} label="Copy transaction hash" className="size-11 sm:size-8" />
              {intent.blockHeight && intent.status === 'CONFIRMED' ? <p className="text-xs text-ink-2">Block {intent.blockHeight}</p> : null}
            </Detail> : null}
          </Details>
        </div>
      </Card>
      <Card>
        <CardHeader title="Wire arguments" description="Sent in exactly this order. Empty values are shown as two quotes." />
        <dl className="divide-y divide-line px-5">
          {wireNames.map((name, index) => (
            <div key={name} className="grid min-w-0 gap-1 py-2.5 text-[13px] sm:grid-cols-[124px_minmax(0,1fr)] sm:gap-4">
              <dt className="text-ink-2"><span className="mr-2 tabular text-ink-3">{index + 1}</span>{name}</dt>
              <dd className="min-w-0 break-all text-ink"><code translate="no">{JSON.stringify(intent.signing.args[index])}</code></dd>
            </div>
          ))}
        </dl>
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        {canAct && adenaAvailable() ? (
          <>
            <Button variant="primary" loading={busy === 'sign'} disabled={Boolean(busy)} onClick={() => void run('sign')}>Open Adena to sign</Button>
            <Button loading={busy === 'connect'} disabled={Boolean(busy)} onClick={() => void run('connect')}>{connected ? 'Check Adena connection' : 'Connect Adena'}</Button>
          </>
        ) : canAct ? <a className={textLink} href={adenaDownload} target="_blank" rel="noreferrer">Get Adena, then reload this page</a> : null}
        {!isFinalIntent(intent) ? <Button variant="ghost" disabled={Boolean(busy) || request.isFetching} onClick={() => void request.refetch()}>Check status</Button> : null}
        {canAct && !confirmRetire ? <Button variant="ghost" disabled={Boolean(busy)} onClick={() => setConfirmRetire(true)}>Retire unsigned request</Button> : null}
      </div>
      {canAct && confirmRetire ? <Notice tone="warning" title="Retire this request?">
        <p>Only retire an unsigned request. Retirement does not cancel a transaction already sent to the network.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="danger" loading={busy === 'retire'} disabled={Boolean(busy)} onClick={() => void run('retire')}>Confirm retirement</Button>
          <Button variant="ghost" disabled={Boolean(busy)} onClick={() => setConfirmRetire(false)}>Keep request</Button>
        </div>
      </Notice> : null}
    </div>
  );
}

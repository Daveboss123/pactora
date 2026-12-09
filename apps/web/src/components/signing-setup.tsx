import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { adenaAvailable, adenaDownload, connectAdena } from '@/lib/adena';
import { chainDiagnostics, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { attemptedHere, chainRegistered, isFinalIntent, listRegistrationIntents, signingAllowed } from '@/lib/signing';
import type { Me, Organization } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useWorkspace } from './app-shell';
import { SigningWalletField, usePrepareSigning } from './prepare-signing';
import { ErrorPanel, FormError, Notice } from './states';
import { modeLabels } from './status';
import { Badge, Button, Card, CardHeader, buttonClass } from './ui';

export function SigningSetup({ org, me }: { org: Organization; me: Me }) {
  const { refresh } = useWorkspace();
  const registered = chainRegistered(org);
  const linked = me.wallets.filter((wallet) => wallet.active);
  const [chosen, setChosen] = useState('');
  const address = linked.length === 1 ? linked[0].address : linked.some((wallet) => wallet.address === chosen) ? chosen : '';
  const { prepare, busy, error, clearError } = usePrepareSigning();
  const [checking, setChecking] = useState(false);
  const [walletError, setWalletError] = useState('');
  const requests = useQuery({
    queryKey: ['signing-intents', 'registration', org.id],
    queryFn: () => listRegistrationIntents(org.id),
    enabled: !registered,
    refetchInterval: (query) => query.state.data?.some((request) => !isFinalIntent(request)) ? 8_000 : false
  });
  const diagnostics = useQuery({
    queryKey: ['chain-diagnostics', org.id], queryFn: () => chainDiagnostics(org.id), enabled: !registered
  });
  const network = diagnostics.data?.chainId;
  const confirmed = registered || Boolean(requests.data?.some((request) => request.status === 'CONFIRMED'));
  const outstanding = (requests.data ?? []).filter((request) => !isFinalIntent(request));
  const pending = outstanding.find((request) => request.reportedHash || attemptedHere(request.id) || ['SUBMITTED', 'UNKNOWN', 'FAILED'].includes(request.status))
    ?? outstanding.find(signingAllowed)
    ?? outstanding[0];
  const canContinue = pending && signingAllowed(pending) && !attemptedHere(pending.id);
  const step = confirmed ? 4 : linked.length ? 3 : 2;

  const checkStatus = async () => {
    clearError();
    setWalletError('');
    await Promise.all([requests.refetch(), refresh()]);
  };

  const review = async () => {
    if (!address || checking || busy || pending || confirmed) return;
    setChecking(true);
    setWalletError('');
    clearError();
    try {
      // Check the current browser's wallet before creating a reservation on the server.
      const selected = await connectAdena();
      if (selected.address !== address) throw new Error(`In Adena, select the wallet ending in ${address.slice(-8)} before reviewing this organisation’s registration.`);
      if (network && selected.chainId !== network) throw new Error(`Switch Adena to ${network}, then review the registration again.`);
      await prepare({ scope: 'organization', orgId: org.id, input: { kind: 'register', wallet: address } });
      void requests.refetch();
    } catch (failure) {
      setWalletError(errorMessage(failure));
    } finally {
      setChecking(false);
    }
  };

  const steps = [
    { title: 'Check your organisation', text: `${modeLabels[org.mode]}. Use the organisation switcher if this is not the one you want.` },
    { title: 'Link the right wallet', text: 'Select the wallet in Adena, then link it to your Pactora account. Use different wallets for buyer and supplier QA.' },
    { title: 'Register the organisation', text: 'Review, sign once in Adena, and wait for Pactora to confirm. Linking alone does not grant signing authority.' }
  ];

  return (
    <Card>
      <CardHeader title="Signing setup" description={org.profile.name} actions={
        <Badge tone={confirmed && !org.sync_conflict ? 'success' : 'neutral'} dot={false}>
          {org.sync_conflict ? 'Needs review' : confirmed ? 'Setup complete' : `Step ${step} of 3`}
        </Badge>
      } />
      <ol className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0" aria-label="Signing setup steps">
        {steps.map(({ title, text }, index) => {
          const number = index + 1;
          const done = number < step;
          return (
            <li key={title} aria-current={number === step ? 'step' : undefined} className="flex min-w-0 items-start gap-3 px-5 py-4">
              <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
                done ? 'border-line bg-surface-2 text-ink-2' : number === step ? 'border-primary/30 bg-primary-soft text-primary' : 'border-line text-ink-3')}
                aria-hidden="true">{done ? <Check className="size-3.5" /> : number}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{title}{done ? <span className="sr-only"> — complete</span> : null}</p>
                <p className="mt-1 text-[13px] leading-5 text-ink-2">{text}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-col gap-3 border-t border-line px-5 py-4">
        {org.sync_conflict ? <Notice tone="warning" title="Signing is paused">This organisation’s chain record needs to be reconciled before it can sign.</Notice>
          : confirmed ? <p className="text-sm text-ink-2" role="status">This organisation is registered. You can continue to your orders.</p>
          : requests.isPending ? <p className="text-sm text-ink-2" role="status">Checking for an existing registration…</p>
          : requests.isError ? <ErrorPanel error={requests.error} onRetry={() => void checkStatus()} />
          : pending ? (
            <>
              <Notice tone={canContinue ? 'info' : 'warning'} live title={
                canContinue ? 'Registration ready for review' : pending.retireRequestedAt ? 'Retired registration is still reserved' : 'Registration is waiting for the network'
              }>
                <p>Wallet ending in <MonoSuffix address={pending.signing.signer} /> · Deadline {formatDateTime(pending.signUntil)}</p>
                <p className="mt-1">{canContinue
                  ? 'Open this request and make sure the same wallet is selected in Adena. If you meant to use another wallet, retire this request from the review.'
                  : 'Do not start another request. Pactora must confirm the original result or verify that the signing deadline passed before you can use another wallet.'}</p>
              </Notice>
              <div className="flex flex-wrap gap-2">
                <Link to={`/app/signing/${pending.id}`} className={buttonClass(canContinue ? 'primary' : 'secondary')}>Open registration request</Link>
                <Button variant="ghost" disabled={requests.isFetching} onClick={() => void checkStatus()}>Check registration status</Button>
              </div>
            </>
          ) : !linked.length ? (
            <a href="#signing-wallets" className={buttonClass('primary', 'md', 'self-start')}>Go to signing wallets</a>
          ) : !adenaAvailable() ? (
            <a href={adenaDownload} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'md', 'self-start')}>Get Adena to register</a>
          ) : (
            <>
              <FormError>{walletError || error}</FormError>
              <div className="max-w-sm">
                <SigningWalletField wallets={linked} address={address} setAddress={(value) => { setChosen(value); setWalletError(''); clearError(); }}
                  disabled={checking || busy} placeholder={linked.length > 1 ? 'Choose this organisation’s wallet' : undefined} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" loading={checking || busy} disabled={!address} onClick={() => void review()}>Review registration</Button>
                <a href="#signing-wallets" className={buttonClass('ghost')}>Link another wallet</a>
                {error ? <Button variant="ghost" disabled={requests.isFetching} onClick={() => void checkStatus()}>Check registration status</Button> : null}
              </div>
            </>
          )}
      </div>
    </Card>
  );
}

function MonoSuffix({ address }: { address: string }) {
  return <code translate="no">{address.slice(-8)}</code>;
}

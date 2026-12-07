import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';
import { truncateMiddle } from '@/lib/format';
import { findOpenSigningIntent, prepareSigningIntent } from '@/lib/signing';
import type { PrepareRequest } from '@/lib/signing';
import type { WalletBinding } from '@/lib/types';
import { Field, Select } from './ui';

export function usePrepareSigning() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const requestKey = useRef<{ fingerprint: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const prepare = async (request: PrepareRequest) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const fingerprint = JSON.stringify(request);
      if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: crypto.randomUUID() };
      const intent = await findOpenSigningIntent(request) ?? await prepareSigningIntent(request, requestKey.current.key);
      client.setQueryData(['signing-intent', intent.id], intent);
      void client.invalidateQueries({ queryKey: ['signing-intents'] });
      navigate(`/app/signing/${intent.id}`);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return { busy, error, prepare };
}

export function useSigningWallet(wallets: WalletBinding[]) {
  const active = wallets.filter((wallet) => wallet.active);
  const [chosen, setChosen] = useState('');
  const address = active.some((wallet) => wallet.address === chosen) ? chosen : active[0]?.address ?? '';
  return { wallets: active, address, setAddress: setChosen };
}

export function SigningWalletField({ wallets, address, setAddress, disabled }: ReturnType<typeof useSigningWallet> & { disabled?: boolean }) {
  return (
    <Field label="Signing wallet" hint="The account selected in Adena must match this address.">
      <Select name="signing-wallet" value={address} disabled={disabled} onChange={(event) => setAddress(event.target.value)}>
        {wallets.map((wallet) => <option key={wallet.id} value={wallet.address}>{truncateMiddle(wallet.address, 16, 8)}</option>)}
      </Select>
    </Field>
  );
}

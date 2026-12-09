import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, errorMessage, getOrganization } from '@/lib/api';
import { truncateMiddle } from '@/lib/format';
import { chainRegistered, findOpenSigningIntent, prepareSigningIntent } from '@/lib/signing';
import type { PrepareRequest } from '@/lib/signing';
import type { Organization, WalletBinding } from '@/lib/types';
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
      setError(request.scope === 'organization' && request.input.kind === 'register' && failure instanceof ApiError && failure.code === 'ALREADY_REGISTERED'
        ? 'This organisation already has a registration or an outstanding request. Check its status before trying again.'
        : errorMessage(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return { busy, error, prepare, clearError: () => setError('') };
}

type WalletChoice = { wallets: WalletBinding[]; address: string; setAddress: (address: string) => void; preferredAddress?: string };

export function useSigningWallet(wallets: WalletBinding[], preferredBindingId?: string | null): WalletChoice {
  const active = wallets.filter((wallet) => wallet.active);
  const [chosen, setChosen] = useState('');
  const preferredAddress = active.find((wallet) => wallet.id === preferredBindingId)?.address;
  const address = active.some((wallet) => wallet.address === chosen) ? chosen : preferredAddress ?? active[0]?.address ?? '';
  return { wallets: active, address, setAddress: setChosen, preferredAddress };
}

export function useOrganisationSigningWallet(wallets: WalletBinding[], org: Organization) {
  const registeredOwner = org.role === 'owner' && chainRegistered(org);
  const record = useQuery({
    queryKey: ['organization', org.id], queryFn: () => getOrganization(org.id),
    enabled: registeredOwner && !org.owner_binding_id && wallets.filter((wallet) => wallet.active).length > 1
  });
  return useSigningWallet(wallets, registeredOwner ? (record.data?.owner_binding_id ?? org.owner_binding_id) : undefined);
}

export function SigningWalletField({ wallets, address, setAddress, preferredAddress, disabled, placeholder }: WalletChoice & { disabled?: boolean; placeholder?: string }) {
  return (
    <Field label="Signing wallet" hint={preferredAddress
      ? 'The confirmed owner wallet for this organisation is marked below. Select the same address in Adena.'
      : 'Select an authorised wallet for this organisation. The address selected in Adena must match.'}>
      <Select name="signing-wallet" value={address} disabled={disabled} onChange={(event) => setAddress(event.target.value)}>
        {placeholder ? <option value="" disabled>{placeholder}</option> : null}
        {wallets.map((wallet) => <option key={wallet.id} value={wallet.address}>
          {truncateMiddle(wallet.address, 16, 8)}{wallet.address === preferredAddress ? ' · Owner wallet' : ''}
        </option>)}
      </Select>
    </Field>
  );
}

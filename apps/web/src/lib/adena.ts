import type { SigningPayload } from './signing';

type Result = { code?: number; status?: string; type?: string; data?: Record<string, unknown> };
type ContractRequest = {
  messages: [{ type: '/vm.m_call'; value: { caller: string; send: ''; pkg_path: string; func: 'Apply'; args: string[] } }];
  networkInfo: { chainId: string; rpcUrl: string };
};
type Provider = {
  AddEstablish(name: string): Promise<Result>;
  GetAccount(): Promise<Result>;
  GetNetwork(): Promise<Result>;
  DoContract(input: ContractRequest): Promise<Result>;
};

export const adenaDownload = 'https://adena.app/';
export const gnoAddress = /^g1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38}$/;
const txHash = /^(?:[a-fA-F0-9]{64}|[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=)$/;

export function readAdenaHash(value: unknown) {
  if (typeof value !== 'string') return null;
  const hash = value.trim();
  return txHash.test(hash) ? hash : null;
}

function installedProvider() {
  const provider = (window as Window & { adena?: Partial<Provider> }).adena;
  return typeof provider?.AddEstablish === 'function' && typeof provider.GetAccount === 'function' &&
    typeof provider.GetNetwork === 'function' && typeof provider.DoContract === 'function' ? provider as Provider : undefined;
}

export const adenaAvailable = () => Boolean(installedProvider());

function provider() {
  const wallet = installedProvider();
  if (!wallet) throw new Error('Adena isn’t available in this browser. Install or enable the extension, then reload this page.');
  return wallet;
}

function walletError(result: Result) {
  switch (result.type) {
    case 'NOT_CONNECTED': return 'Connect Pactora to Adena first.';
    case 'WALLET_LOCKED': return 'Unlock Adena, then try again.';
    case 'NO_ACCOUNT': return 'Select a Gno account and network in Adena.';
    case 'CONNECTION_REJECTED': return 'The connection request was declined. No wallet was linked.';
    default: return 'Adena could not read your wallet. Check the extension and try again.';
  }
}

function ok(result: Result) {
  return result.code === 0 && result.status === 'success';
}

export async function connectAdena() {
  const connection = await provider().AddEstablish('Pactora');
  if (!ok(connection) && connection.type !== 'ALREADY_CONNECTED') throw new Error(walletError(connection));
  return readAdenaAccount();
}

async function account(wallet: Provider) {
  const result = await wallet.GetAccount();
  if (!ok(result)) throw new Error(walletError(result));
  const { address, chainId, coins } = result.data ?? {};
  if (typeof address !== 'string' || !gnoAddress.test(address) || typeof chainId !== 'string') {
    throw new Error('Select a Gno wallet and network in Adena.');
  }
  return { address, chainId, coins };
}

export function readAdenaAccount() {
  return account(provider());
}

function rpcEndpoint(value: unknown) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) return null;
    return url.href.replace(/\/$/, '');
  } catch {
    return null;
  }
}

type Broadcast = { state: 'reported'; hash: string } | { state: 'not-broadcast'; message: string } | { state: 'unknown' };

/** Verify the selected account/network, then return the one explicit handoff. No application keys or funds. */
export async function prepareAdenaBroadcast(signing: SigningPayload): Promise<() => Promise<Broadcast>> {
  const wallet = provider();
  const [selected, network] = await Promise.all([account(wallet), wallet.GetNetwork()]);
  if (!ok(network)) throw new Error(walletError(network));
  const expectedRpc = rpcEndpoint(signing.rpc);
  if (selected.chainId !== signing.chainId || network.data?.chainId !== signing.chainId || !expectedRpc ||
      rpcEndpoint(network.data?.rpcUrl) !== expectedRpc) {
    throw new Error(`Switch Adena to ${signing.chainId} using the RPC shown in this review, then try again.`);
  }
  if (selected.address !== signing.signer) throw new Error('Select the signing address shown in this review in Adena.');
  if (typeof selected.coins === 'string' && !/(?:^|,)\s*[1-9][0-9]*ugnot(?:,|$)/.test(selected.coins)) {
    throw new Error(`This wallet has no GNOT for fees on ${signing.chainId}. Fund it on that network before signing.`);
  }

  return async () => {
    try {
      const result = await wallet.DoContract({
        messages: [{
          type: '/vm.m_call',
          value: { caller: signing.signer, send: '', pkg_path: signing.realm, func: signing.function, args: [...signing.args] }
        }],
        networkInfo: { chainId: signing.chainId, rpcUrl: signing.rpc }
      });
      const hash = readAdenaHash(result.data?.hash);
      if (hash) return { state: 'reported', hash };
      if (result.type === 'TRANSACTION_REJECTED' || result.type === 'SIGN_REJECTED') {
        return { state: 'not-broadcast', message: 'You declined the signature in Adena. No transaction was sent.' };
      }
      if (['WALLET_LOCKED', 'NOT_CONNECTED', 'NO_ACCOUNT', 'ACCOUNT_MISMATCH', 'INVALID_FORMAT', 'UNSUPPORTED_TYPE'].includes(result.type ?? '')) {
        return { state: 'not-broadcast', message: 'Adena refused this request before approval. Check the selected wallet and network.' };
      }
      return { state: 'unknown' };
    } catch {
      // A provider or RPC exception does not establish whether it already broadcast.
      return { state: 'unknown' };
    }
  };
}

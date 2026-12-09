import { z } from 'zod';
import type { Config } from './config.js';
import { sha256 } from './commitment.js';
import { addressPattern, chainKeyPattern, orderKeyPattern, opaque, digest } from './domain.js';

export type Args = [op: string, operation: string, org: string, target: string, reference: string, revision: string, commitment: string, option: string, deadline: string];
export type Observation = {hash: string; height: number; txIndex: number; eventIndex: number; time: string; actor: string; args: Args; state: string; wire: string};
export type Block = {height: number; time: string; observations: Observation[]; transactions: {hash: string; failed: boolean}[]};
export interface Chain {
  tip(): Promise<number>;
  block(height: number): Promise<Block>;
  proof(actor: string, op: string): Promise<string>;
  snapshot(order: string): Promise<string>;
}

const version = z.string().regex(/^(0|[1-9][0-9]{0,5})$/);
const statuses = new Set(['', 'PENDING_SUPPLIER','AMENDMENT_PENDING','ACCEPTED','DECLINED','CANCELLED','COMPLETED']);
const field = /^[a-z0-9_]{0,106}$/;
const opPattern = /^[a-z_]{1,24}$/;
export function parseWire(wire: string): {actor: string; args: Args; state: string} {
  const [tag, actor, op, operation, org, target, ref, revision, commitment, option, deadline, state, ...extra] = wire.split('|');
  if (extra.length || tag !== 'p2' || !statuses.has(state) || !addressPattern.test(actor) || !opaque.safeParse(op).success || !opPattern.test(operation) ||
    !(org === '' || chainKeyPattern.test(org)) || ![target,ref,option].every(x => typeof x === 'string' && field.test(x)) ||
    !version.safeParse(revision).success || !/^[1-9][0-9]{0,11}$/.test(deadline ?? '') || !(commitment === '' || digest.safeParse(commitment).success)) throw new Error('Invalid Pactora realm receipt');
  return {actor, args: [op, operation, org, target, ref, revision, commitment, option, deadline], state};
}

export function hashInput(value: string) {
  if (/^[A-Fa-f0-9]{64}$/.test(value)) return value.toLowerCase();
  const bytes = Buffer.from(value, 'base64');
  return bytes.length === 32 && bytes.toString('base64') === value ? bytes.toString('hex') : null;
}

function decodeBase64(value: string) {
  const b = Buffer.from(value, 'base64');
  if (b.toString('base64') !== value) throw new Error('Invalid RPC byte encoding');
  return b;
}

const header = z.object({chain_id: z.string(), height: z.coerce.number().int().positive(), time: z.iso.datetime({offset: true})});
const blockSchema = z.object({block: z.object({header, data: z.object({txs: z.array(z.string()).nullable()})})});
const resultSchema = z.object({height: z.coerce.number().int().positive(), results: z.object({deliver_tx: z.array(z.object({
  ResponseBase: z.object({Error: z.unknown(), Events: z.array(z.unknown()).nullable()}).refine(v => Object.hasOwn(v, 'Error'))
})).nullable()})});
// The v1.8.1 wire discriminator is /tm.Event (chain/amino_package.go).
const eventSchema = z.object({'@type': z.literal('/tm.Event'), type: z.literal('PactoraOperation'), pkg_path: z.string(),
  attrs: z.tuple([z.object({key: z.literal('receipt'), value: z.string().max(600)})])});
const statusSchema = z.object({node_info: z.object({network: z.string()}), sync_info: z.object({catching_up: z.boolean(), latest_block_height: z.coerce.number().int().nonnegative()})});
const vmResult = z.object({response: z.object({ResponseBase: z.object({Error: z.null(), Data: z.string()})})});

/** Verified against TM2 JSON-RPC and the Pactora event emitted on a real chain.
 * The configured TLS RPC is a trust root; this is not a light client. */
export class RpcChain implements Chain {
  constructor(private readonly c: Config, private readonly fetcher: typeof fetch = fetch) {}

  private async rpc(method: string, params: Record<string, string> = {}) {
    const result = await this.fetcher(this.c.GNO_RPC_URL, {
      method: 'POST', headers: {'content-type': 'application/json'}, redirect: 'error', signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})
    });
    if (!result.ok) throw new Error(`Gno RPC HTTP ${result.status}`);
    const data = z.object({jsonrpc: z.literal('2.0'), id: z.union([z.literal(1),z.literal('1')]), result: z.unknown(), error: z.unknown().optional()}).parse(await result.json());
    if (data.error || data.result === undefined) throw new Error(`Gno RPC failed: ${method}`);
    return data.result;
  }

  async tip() {
    const node = statusSchema.parse(await this.rpc('status'));
    if (node.node_info.network !== this.c.GNO_CHAIN_ID || node.sync_info.catching_up) throw new Error('RPC reports the wrong network or is still syncing');
    return node.sync_info.latest_block_height;
  }

  async block(height: number): Promise<Block> {
    const h = String(height);
    const block = blockSchema.parse(await this.rpc('block', {height: h})).block;
    if (block.header.chain_id !== this.c.GNO_CHAIN_ID || block.header.height !== height) throw new Error('RPC returned an incorrect block');
    const txs = block.data.txs ?? [];
    if (!txs.length) return {height,time:block.header.time,observations: [], transactions: []};
    const outcome = resultSchema.parse(await this.rpc('block_results', {height: h}));
    const results = outcome.results.deliver_tx ?? [];
    if (outcome.height !== height || txs.length !== results.length) throw new Error('Block/results mismatch');
    const observations: Observation[] = [];
    const transactions = txs.map((bytes, txIndex) => {
      const hash = sha256(decodeBase64(bytes));
      const delivered = results[txIndex].ResponseBase;
      const failed = delivered.Error !== null;
      if (!failed) (delivered.Events ?? []).forEach((event, eventIndex) => {
        const e = eventSchema.safeParse(event);
        if (!e.success) {
          if (event && typeof event === 'object' && 'pkg_path' in event && event.pkg_path === this.c.GNO_REALM_PATH && 'type' in event && event.type === 'PactoraOperation')
            throw new Error('Malformed Pactora realm event');
          return;
        }
        if (e.data.pkg_path !== this.c.GNO_REALM_PATH) return;
        const wire = e.data.attrs[0].value;
        observations.push({hash, height, txIndex, eventIndex, time: block.header.time, wire, ...parseWire(wire)});
      });
      return {hash, failed};
    });
    return {height,time:block.header.time,observations, transactions};
  }

  private async evalString(expr: string) {
    const query = `${this.c.GNO_REALM_PATH}.${expr}`;
    const result = vmResult.parse(await this.rpc('abci_query', {path: 'vm/qeval_json', data: Buffer.from(query).toString('base64')}));
    const parsed = z.object({results: z.tuple([z.object({T: z.object({'@type': z.literal('/gno.PrimitiveType'), value: z.literal('16')}),
      V: z.object({'@type': z.literal('/gno.StringValue'), value: z.string()}).optional()})])})
      .parse(JSON.parse(decodeBase64(result.response.ResponseBase.Data).toString('utf8')));
    return parsed.results[0].V?.value ?? '';
  }

  async proof(actor: string, op: string) {
    if (!addressPattern.test(actor) || !opaque.safeParse(op).success) throw new Error('Invalid proof arguments');
    return this.evalString(`Proof(${JSON.stringify(actor)},${JSON.stringify(op)})`);
  }

  async snapshot(order: string) {
    if (!orderKeyPattern.test(order)) throw new Error('Invalid chain order key');
    return this.evalString(`Snapshot(${JSON.stringify(order)})`);
  }

  async organizationSnapshot(org: string) {
    if (!chainKeyPattern.test(org)) throw new Error('Invalid chain organization key');
    return this.evalString(`OrganizationSnapshot(${JSON.stringify(org)})`);
  }
  async walletRole(org: string, wallet: string) {
    if (!chainKeyPattern.test(org) || !addressPattern.test(wallet)) throw new Error('Invalid wallet role arguments');
    return this.evalString(`WalletRole(${JSON.stringify(org)},${JSON.stringify(wallet)})`);
  }
}

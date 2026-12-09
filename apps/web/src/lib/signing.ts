import { api } from './api';
import type { IntentState, Organization, ReceiptBody, Role, Terms } from './types';

export const wireNames = ['op', 'kind', 'org', 'target', 'ref', 'revision', 'digest', 'option', 'deadline'] as const;

export type SigningPayload = {
  chainId: string;
  rpc: string;
  signer: string;
  realm: string;
  function: 'Apply';
  args: [string, string, string, string, string, string, string, string, string];
  gnoConnectPath: string;
  send: '';
};

export type SigningIntent = {
  id: string;
  status: IntentState;
  reportedHash: string | null;
  txHash: string | null;
  blockHeight: string | null;
  reason: string | null;
  signUntil: string | null;
  retireRequestedAt: string | null;
  canSign: boolean;
  preview: { action: string; organizationId: string | null; orderId: string | null; revision: number; version: number | null; commitment: string | null };
  signing: SigningPayload;
  attempts?: { tx_hash: string; reported_at: string; block_height: string | null; outcome: string | null }[];
};

export type Narrative = { summary: string; documents?: string[] };

export type AffectedRecord =
  | { type: 'order'; sku?: string }
  | { type: 'receipt'; id: string; sku?: string }
  | { type: 'invoice'; id: string; sku?: string };

export type RaiseDetails = Narrative & {
  type: 'quantity' | 'condition' | 'pricing' | 'invoice' | 'other';
  affected: AffectedRecord;
  reconciliationId?: string;
  issueKeys?: string[];
};

export type ResolutionDetails = Narrative & {
  outcome: 'replace' | 'invoice_correction' | 'accept_partial' | 'adjustment' | 'no_discrepancy';
  extent: 'partial' | 'final';
  reference?: string;
};

export type OrderAction =
  | { kind: 'create' | 'accept' | 'decline' | 'cancel_offer' | 'accept_amendment' | 'reject_amendment' | 'close_accept' | 'close_reject' | 'cancel_accept' | 'cancel_reject' }
  | { kind: 'amend'; terms: Terms }
  | { kind: 'receive'; report: ReceiptBody }
  | { kind: 'ack_receipt'; receiptId: string }
  | { kind: 'contest_receipt'; receiptId: string; details: { summary: string; documents?: string[] } }
  | { kind: 'raise'; details: RaiseDetails }
  | { kind: 'respond'; caseId: string; details: Narrative }
  | { kind: 'resolve_propose'; caseId: string; details: ResolutionDetails }
  | { kind: 'resolve_accept' | 'resolve_reject'; caseId: string }
  | { kind: 'close_propose'; extent: 'complete' | 'waive'; explanation: string }
  | { kind: 'cancel_propose'; explanation: string };

export type OrganizationAction =
  | { kind: 'register'; wallet: string }
  | { kind: 'set_wallet'; wallet: string; revision: number; bindingId: string; role: Exclude<Role, 'owner'> | 'none' }
  | { kind: 'promote_supplier'; wallet: string; revision: number }
  | { kind: 'propose_owner'; wallet: string; revision: number; bindingId: string }
  | { kind: 'cancel_owner' | 'accept_owner' | 'recover_owner'; wallet: string; revision: number }
  | { kind: 'set_recovery'; wallet: string; revision: number; bindingId: string | null };

export type PrepareRequest =
  | { scope: 'wallet'; address: string }
  | { scope: 'organization'; orgId: string; input: OrganizationAction }
  | { scope: 'order'; orderId: string; input: OrderAction & { orgId: string; revision: number; wallet: string } };

export const signingActions: Record<string, { label: string; effect: string }> = {
  link: { label: 'Link wallet', effect: 'Prove that you control this address. This does not grant organisation signing authority.' },
  register: { label: 'Register organisation', effect: 'Register this organisation and authorise its owner’s wallet.' },
  set_wallet: { label: 'Change signing authority', effect: 'Update which actions the member’s wallet may sign on behalf of the organisation.' },
  promote_supplier: { label: 'Switch to a full supplier workspace', effect: 'Remove the single-order limit without changing existing records.' },
  propose_owner: { label: 'Nominate a new owner', effect: 'Designate another member’s verified wallet as the next owner. It takes effect only when that wallet accepts.' },
  cancel_owner: { label: 'Cancel owner nomination', effect: 'Withdraw the pending owner nomination. The current owner keeps authority.' },
  accept_owner: { label: 'Accept ownership', effect: 'Become the organisation owner with the nominated wallet.' },
  set_recovery: { label: 'Set recovery wallet', effect: 'Bind a spare wallet that can restore ownership if the owner wallet is lost.' },
  recover_owner: { label: 'Recover ownership', effect: 'Restore this designated wallet as the organisation owner.' },
  create: { label: 'Share order', effect: 'Share the current terms with the supplier so they can review and respond.' },
  accept: { label: 'Accept order', effect: 'Accept the offered terms and allow delivery and invoice records to be added.' },
  decline: { label: 'Decline order', effect: 'Decline the offered terms. This order will not proceed.' },
  cancel_offer: { label: 'Withdraw offer', effect: 'Withdraw this offer before the supplier accepts it.' },
  amend: { label: 'Propose amendment', effect: 'Propose revised terms. They do not take effect unless the other party accepts them.' },
  accept_amendment: { label: 'Accept amendment', effect: 'Make the proposed version the current terms.' },
  reject_amendment: { label: 'Reject amendment', effect: 'Keep the previous terms and reject the proposed version.' },
  receive: { label: 'Record receipt', effect: 'Add the receiving report. Only accepted quantities count towards fulfilment.' },
  ack_receipt: { label: 'Acknowledge receipt', effect: 'Record that the supplier acknowledges this receiving report.' },
  contest_receipt: { label: 'Contest receipt', effect: 'Open a discrepancy about this report instead of acknowledging it.' },
  raise: { label: 'Raise issue', effect: 'Open a documented issue against this order, a receiving report or an invoice.' },
  respond: { label: 'Respond to issue', effect: 'Add your side of the record. The issue stays open until both sides settle it.' },
  resolve_propose: { label: 'Propose resolution', effect: 'Propose how to settle this issue. It only takes effect when the other party accepts it.' },
  resolve_accept: { label: 'Accept resolution', effect: 'Accept the proposed resolution and record the outcome against the issue.' },
  resolve_reject: { label: 'Reject resolution', effect: 'Reject the proposed resolution and keep the issue open.' },
  close_propose: { label: 'Propose closure', effect: 'Ask the other party to approve closing the order under these conditions.' },
  cancel_propose: { label: 'Propose cancellation', effect: 'Ask the other party to approve cancelling the order.' },
  close_accept: { label: 'Accept closure', effect: 'Close the order after both sides’ signed approval is confirmed.' },
  close_reject: { label: 'Reject closure', effect: 'Decline the proposed closure and keep the order open.' },
  cancel_accept: { label: 'Accept cancellation', effect: 'Cancel the order after both sides’ signed approval is confirmed.' },
  cancel_reject: { label: 'Reject cancellation', effect: 'Decline the proposed cancellation and keep the order open.' }
};

export const listSigningIntents = (query?: { limit?: number; after?: string }) => api<SigningIntent[]>('/signing-intents', { query });
export const getSigningIntent = (id: string) => api<SigningIntent>(`/signing-intents/${id}`);
export const reportTransaction = (id: string, hash: string) =>
  api<SigningIntent>(`/signing-intents/${id}/reported-transaction`, { method: 'POST', body: { hash } });
export const retireSigningIntent = (id: string) =>
  api<SigningIntent>(`/signing-intents/${id}/retire`, { method: 'POST', body: {} });

export const listSignatories = (orgId: string) => api<{
  id: string; address: string; user_id: string; role: Role; signer_role: Role | null; active: boolean | null; tx_hash: string | null;
}[]>(`/organizations/${orgId}/signatories`);

export function prepareSigningIntent(request: PrepareRequest, idempotencyKey: string) {
  if (request.scope === 'wallet') {
    return api<SigningIntent>('/wallets/challenges', { method: 'POST', body: { address: request.address }, idempotencyKey });
  }
  const path = request.scope === 'organization' ? `/organizations/${request.orgId}` : `/purchase-orders/${request.orderId}`;
  return api<SigningIntent>(`${path}/signing-intents`, { method: 'POST', body: request.input, idempotencyKey });
}

export function chainRegistered(org: Organization) {
  return org.chain_revision > 0 && Boolean(org.chain_key);
}

export function isFinalIntent(intent: SigningIntent) {
  return intent.status === 'CONFIRMED' || intent.status === 'EXPIRED';
}

export async function listRegistrationIntents(orgId: string) {
  const registrations: SigningIntent[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await listSigningIntents({ after, limit: 100 });
    registrations.push(...page.filter(({ preview }) => preview.organizationId === orgId && preview.action === 'register'));
    if (page.length < 100) return registrations;
    after = page.at(-1)?.id;
  }
}

const markerKey = (id: string) => `pactora:wallet-attempt:${id}`;

export function attemptedHere(id: string) {
  try { return localStorage.getItem(markerKey(id)) === '1'; }
  catch { return false; }
}

export function markWalletAttempt(id: string) {
  if (attemptedHere(id)) throw new Error('A wallet request is already outstanding. Check its status before trying anything else.');
  try { localStorage.setItem(markerKey(id), '1'); }
  catch { throw new Error('Allow browser storage for Pactora before signing so an interrupted wallet request can be recovered.'); }
}

export function clearWalletAttempt(id: string) {
  try { localStorage.removeItem(markerKey(id)); }
  catch { /* If storage is unavailable, leave the guard intact. */ }
}

export function signingAllowed(intent: SigningIntent) {
  const { id, status, canSign, retireRequestedAt, signUntil, signing, preview } = intent;
  return status === 'AWAITING_SIGNATURE' && canSign && !retireRequestedAt && !intent.reportedHash &&
    Boolean(signUntil) && Date.parse(signUntil!) > Date.now() &&
    typeof signing.chainId === 'string' && Boolean(signing.chainId) && /^gno\.land\/r\/[a-z0-9_/]+$/.test(signing.realm) &&
    signing.function === 'Apply' && signing.send === '' && Array.isArray(signing.args) &&
    signing.args.length === wireNames.length && signing.args.every((arg) => typeof arg === 'string') &&
    signing.args[0] === id && signing.args[1] === preview.action && signing.args[5] === String(preview.revision) &&
    /^[1-9][0-9]{0,11}$/.test(signing.args[8]) && Number(signing.args[8]) * 1000 === Date.parse(signUntil!);
}

function relevant(intent: SigningIntent, request: PrepareRequest) {
  if (isFinalIntent(intent) || (intent.retireRequestedAt && !intent.reportedHash && !attemptedHere(intent.id))) return false;
  const { organizationId, orderId, revision } = intent.preview;
  switch (request.scope) {
    case 'wallet': return !organizationId && !orderId && intent.signing.signer === request.address;
    case 'organization': return !orderId && organizationId === request.orgId && revision === ('revision' in request.input ? request.input.revision : 0) &&
      (request.input.kind !== 'register' || (intent.preview.action === 'register' && intent.signing.signer === request.input.wallet));
    case 'order': return orderId === request.orderId && organizationId === request.input.orgId && revision === request.input.revision;
  }
}

/** Resume the existing request at this revision rather than asking the wallet to send it twice. */
export async function findOpenSigningIntent(request: PrepareRequest) {
  let after: string | undefined;
  for (;;) {
    const page = await listSigningIntents({ after, limit: 100 });
    const found = page.find((intent) => relevant(intent, request));
    if (found) return found;
    if (page.length < 100) return undefined;
    after = page.at(-1)?.id;
  }
}

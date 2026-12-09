/** Human labels for chain operations and workspace activity actions. */

const operations: Record<string, string> = {
  create: 'Order created',
  accept: 'Order accepted',
  decline: 'Order declined',
  cancel_offer: 'Offer cancelled',
  amend: 'Amendment proposed',
  accept_amendment: 'Amendment accepted',
  reject_amendment: 'Amendment rejected',
  receive: 'Delivery recorded',
  ack_receipt: 'Delivery acknowledged',
  contest_receipt: 'Delivery contested',
  raise: 'Issue raised',
  respond: 'Response recorded',
  resolve_propose: 'Resolution proposed',
  resolve_accept: 'Resolution accepted',
  resolve_reject: 'Resolution rejected',
  close_propose: 'Closure proposed',
  close_accept: 'Closure accepted',
  close_reject: 'Closure declined',
  cancel_propose: 'Cancellation proposed',
  cancel_accept: 'Cancellation accepted',
  cancel_reject: 'Cancellation declined',
  link: 'Wallet linked',
  register: 'Organisation registered',
  set_wallet: 'Signatory changed',
  promote_supplier: 'Supplier access granted',
  propose_owner: 'Owner nominated',
  cancel_owner: 'Owner nomination cancelled',
  accept_owner: 'Owner change accepted',
  set_recovery: 'Recovery wallet designated',
  recover_owner: 'Recovery completed'
};

const workspace: Record<string, string> = {
  'order.drafted': 'Draft created',
  'order.edited': 'Draft edited',
  'organization.created': 'Organisation created',
  'organization.updated': 'Organisation details updated',
  'membership.changed': 'Member access changed',
  'invitation.created': 'Invitation created',
  'invitation.reissued': 'Invitation reissued',
  'invitation.revoked': 'Invitation revoked',
  'invitation.accepted': 'Invitation accepted',
  'auditor.revoked': 'Auditor access revoked',
  'document.stored': 'Evidence stored',
  'document.expired': 'Incomplete upload expired',
  'shipment.noted': 'Shipment notice recorded',
  'invoice.recorded': 'Invoice recorded',
  'invoice.replaced': 'Invoice corrected',
  'invoice.reconciled': 'Invoice check recorded',
  'reconciliation.reviewed': 'Invoice check reviewed',
  'operator.reconciled': 'Record reconciled by an operator'
};

/** Actions the order detail filter offers, in the order they usually occur. */
export const orderActivityActions = [
  'gno.create',
  'order.drafted',
  'order.edited',
  'gno.accept',
  'gno.decline',
  'gno.cancel_offer',
  'gno.amend',
  'gno.accept_amendment',
  'gno.reject_amendment',
  'gno.receive',
  'gno.ack_receipt',
  'gno.contest_receipt',
  'gno.raise',
  'gno.respond',
  'gno.resolve_propose',
  'gno.resolve_accept',
  'gno.resolve_reject',
  'gno.close_propose',
  'gno.close_accept',
  'gno.close_reject',
  'gno.cancel_propose',
  'gno.cancel_accept',
  'gno.cancel_reject',
  'document.stored',
  'document.expired',
  'shipment.noted',
  'invoice.recorded',
  'invoice.replaced',
  'invoice.reconciled',
  'reconciliation.reviewed',
  'invitation.created',
  'invitation.accepted',
  'auditor.revoked',
  'operator.reconciled',
  'gno.unmatched'
] as const;

function sentence(value: string) {
  const text = value.replace(/[._]/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Recorded action';
}

/** A label for an `activity.action` value, including the `gno.` prefix. */
export function activityLabel(action: string): string {
  if (action === 'gno.unmatched') return 'Unmatched chain action';
  if (action.startsWith('gno.')) return operations[action.slice(4)] ?? sentence(action.slice(4));
  return workspace[action] ?? operations[action] ?? sentence(action);
}

/** A label for a notification `kind`, which is the bare chain operation name. */
export function notificationLabel(kind: string): string {
  return operations[kind] ?? sentence(kind);
}

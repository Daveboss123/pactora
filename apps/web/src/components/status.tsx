import { Badge } from './ui';
import type { Tone } from './ui';
import type { AgreementStatus, FulfillmentStatus, IntentState, OrgMode, ReconciliationStatus, Role } from '@/lib/types';

type Descriptor = { label: string; tone: Tone };

export const agreementStatus: Record<AgreementStatus, Descriptor> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  PENDING_SUPPLIER: { label: 'Waiting for supplier', tone: 'warning' },
  AMENDMENT_PENDING: { label: 'Amendment review', tone: 'warning' },
  ACCEPTED: { label: 'Order accepted', tone: 'success' },
  DECLINED: { label: 'Declined', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  COMPLETED: { label: 'Completed', tone: 'success' }
};

export const fulfillmentStatus: Record<FulfillmentStatus, Descriptor> = {
  NOT_STARTED: { label: 'No deliveries recorded', tone: 'neutral' },
  PARTIALLY_RECEIVED: { label: 'Partially received', tone: 'info' },
  RECEIVED: { label: 'Fully received', tone: 'success' }
};

export const reconciliationStatus: Record<ReconciliationStatus, Descriptor> = {
  NOT_STARTED: { label: 'Not reconciled', tone: 'neutral' },
  MATCHED: { label: 'Invoice matched', tone: 'success' },
  MISMATCH_FOUND: { label: 'Invoice mismatch', tone: 'danger' },
  UNDER_REVIEW: { label: 'Under review', tone: 'info' },
  RESOLUTION_PENDING: { label: 'Resolution pending', tone: 'warning' },
  RESOLVED: { label: 'Resolved', tone: 'success' }
};

export const intentStatus: Record<IntentState, Descriptor> = {
  PREPARED: { label: 'Prepared', tone: 'neutral' },
  AWAITING_SIGNATURE: { label: 'Awaiting signature', tone: 'warning' },
  SUBMITTED: { label: 'Submitted, not confirmed', tone: 'info' },
  UNKNOWN: { label: 'Not yet confirmed', tone: 'warning' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CONFIRMED: { label: 'Confirmed', tone: 'success' },
  EXPIRED: { label: 'Expired', tone: 'neutral' }
};

export const roleLabels: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Admin',
  purchasing: 'Purchasing',
  receiver: 'Receiving',
  finance: 'Finance',
  supplier_admin: 'Supplier admin',
  supplier_operator: 'Supplier operations',
  auditor: 'Auditor'
};

export const modeLabels: Record<OrgMode, string> = {
  buyer: 'Buying organisation',
  supplier: 'Supplier organisation',
  both: 'Buying and supplying'
};

export function AgreementBadge({ value }: { value: AgreementStatus }) {
  const status = agreementStatus[value] ?? { label: value, tone: 'neutral' as Tone };
  return <Badge tone={status.tone}>{status.label}</Badge>;
}

export function FulfillmentBadge({ value }: { value: FulfillmentStatus }) {
  const status = fulfillmentStatus[value] ?? { label: value, tone: 'neutral' as Tone };
  return <Badge tone={status.tone}>{status.label}</Badge>;
}

export function ReconciliationBadge({ value }: { value: ReconciliationStatus }) {
  const status = reconciliationStatus[value] ?? { label: value, tone: 'neutral' as Tone };
  return <Badge tone={status.tone}>{status.label}</Badge>;
}

export function IntentBadge({ value }: { value: IntentState }) {
  const status = intentStatus[value] ?? { label: value, tone: 'neutral' as Tone };
  return <Badge tone={status.tone}>{status.label}</Badge>;
}

import { api } from './api';
import type { Narrative, RaiseDetails } from './signing';

export type DiscrepancyBody = RaiseDetails & {
  evidence?: { documentId: string; sha256: string; size: number }[];
  outcome?: string;
  extent?: string;
};

export type DiscrepancyRow = {
  id: string;
  opened_by: string;
  last_org: string;
  reconciliation_id: string | null;
  resolved: boolean;
  responded: boolean;
  pending_resolution: string | null;
  body: DiscrepancyBody;
  commitment: string;
};

export type DiscrepancyEvent = {
  operation: string;
  org_id: string;
  tx_hash: string | null;
  block_height: number | null;
  artifact_id: string | null;
  body: DiscrepancyBody | null;
  commitment: string | null;
};

export type DiscrepancyDetail = {
  detail: {
    id: string;
    opened_by: string;
    last_org: string;
    responded: boolean;
    resolved: boolean;
    pending_resolution: string | null;
  };
  record: { id: string; body: DiscrepancyBody; commitment: string; version: number; kind: string };
  timeline: DiscrepancyEvent[];
};

export const listDiscrepancies = (orderId: string) =>
  api<DiscrepancyRow[]>(`/purchase-orders/${orderId}/discrepancies`, { query: { limit: 100 } });

export const getDiscrepancy = (orderId: string, caseId: string) =>
  api<DiscrepancyDetail>(`/purchase-orders/${orderId}/discrepancies/${caseId}`);

export const issueTypeLabels: Record<RaiseDetails['type'], string> = {
  quantity: 'Quantity',
  condition: 'Condition',
  pricing: 'Pricing',
  invoice: 'Invoice',
  other: 'Other'
};

export const outcomeLabels: Record<string, string> = {
  replace: 'Replace the record',
  invoice_correction: 'Correct the invoice',
  accept_partial: 'Accept partial fulfilment',
  adjustment: 'Agreed adjustment',
  no_discrepancy: 'No discrepancy found'
};

export function affectedLabel(body: DiscrepancyBody, describe: (reference: string, prefix: string) => string) {
  const { affected } = body;
  if (!affected) return 'This order';
  if (affected.type === 'order') return affected.sku ? `Order line ${affected.sku}` : 'This order';
  if (affected.type === 'receipt') return affected.sku ? `Receiving line ${affected.sku}` : describe(affected.id, 'Receiving report');
  return affected.sku ? `Invoice line ${affected.sku}` : describe(affected.id, 'Invoice');
}

export function eventSummary(event: DiscrepancyEvent) {
  const narrative: Narrative | undefined = event.body ?? undefined;
  return narrative?.summary ?? '';
}

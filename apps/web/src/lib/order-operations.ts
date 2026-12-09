import { api } from './api';
import { currencyDigits, toMinor, toThousandths } from './format';
import type { ComparisonIssue, InvoiceBody, OrderDetail, Organization } from './types';

export type Shipment = { id: string; reference: string; expectedOn: string; notes: string | null; chainAnchored: false };
export type ShipmentInput = { reference: string; expectedOn: string; notes?: string };
export type OrderActor = { org: Organization; buying: boolean; active: boolean };

export function orderActor(order: OrderDetail, org?: Organization): OrderActor | undefined {
  if (!org || org.role === 'auditor' || (org.id !== order.buyerId && org.id !== order.supplierId)) return undefined;
  return { org, buying: org.id === order.buyerId, active: order.agreement === 'ACCEPTED' && !order.terminal && !order.syncConflict && !org.sync_conflict };
}

export const listShipments = (id: string) => api<Shipment[]>(`/purchase-orders/${id}/shipments`, { query: { limit: 100 } });

export const recordShipment = (id: string, orgId: string, shipment: ShipmentInput) =>
  api<Shipment>(`/purchase-orders/${id}/shipments`, { method: 'POST', body: { orgId, ...shipment } });

export const saveInvoice = (id: string, orgId: string, invoice: InvoiceBody, replace?: { id: string; reason: string }) =>
  api<{ id: string; version: number; supersedesId: string | null }>(`/purchase-orders/${id}/invoices${replace ? `/${replace.id}/replacements` : ''}`, {
    method: 'POST', body: { orgId, invoice, ...(replace ? { reason: replace.reason } : {}) }
  });

export const runInvoiceCheck = (orderId: string, orgId: string, invoiceId: string) =>
  api<{ id: string; status: 'MATCHED' | 'MISMATCH_FOUND'; issues: ComparisonIssue[] }>(`/purchase-orders/${orderId}/invoices/${invoiceId}/reconcile`, {
    method: 'POST', body: { orgId }
  });

export const reviewInvoiceCheck = (orderId: string, orgId: string, checkId: string) =>
  api<{ id: string; reviewed: true }>(`/purchase-orders/${orderId}/reconciliations/${checkId}/review`, { method: 'POST', body: { orgId } });

export const invoiceCheckCsv = (orderId: string, checkId: string) => `/api/v1/purchase-orders/${orderId}/reconciliations/${checkId}/export?format=csv`;

const fileTypes: Record<string, readonly string[]> = {
  'application/pdf': ['pdf'], 'image/png': ['png'], 'image/jpeg': ['jpg', 'jpeg']
};
export const evidenceAccept = '.pdf,.png,.jpg,.jpeg';

export function validateEvidence(file: File) {
  const type = file.name.split('.').at(-1)?.toLowerCase();
  if (!type || !fileTypes[file.type]?.includes(type)) return 'Choose a PDF, PNG or JPEG file.';
  if (file.size === 0 || file.size > 5 * 1024 * 1024) return 'Choose a non-empty file up to 5 MB.';
  if (file.name.length > 200 || /[\\/:\u0000-\u001f\u007f]/.test(file.name)) return 'Rename the file using a short filename without slashes or colons.';
  return '';
}

function privateFileUrl(url: string, id: string, verb: 'upload' | 'download') {
  const parsed = new URL(url, window.location.origin);
  if (parsed.origin !== window.location.origin || parsed.pathname !== `/api/v1/documents/${id}/${verb}`) {
    throw new Error('The file link is not valid for this workspace. Try again.');
  }
  return parsed.href;
}

export async function uploadEvidence(orderId: string, orgId: string, file: File) {
  const invalid = validateEvidence(file);
  if (invalid) throw new Error(invalid);
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const { id, url } = await api<{ id: string; url: string }>(`/purchase-orders/${orderId}/documents/upload-intents`, {
    method: 'POST', body: { orgId, filename: file.name, mime: file.type, size: file.size, sha256 }
  });
  const response = await fetch(privateFileUrl(url, id, 'upload'), {
    method: 'PUT', credentials: 'same-origin', redirect: 'error', headers: { 'content-type': file.type }, body: file
  });
  if (!response.ok) throw new Error('The evidence was not stored. Check the file type and try again.');
  const payload = await response.json() as { data?: { id: string; ready: boolean } };
  if (payload.data?.id !== id || !payload.data.ready) throw new Error('The evidence could not be verified. Try again.');
  return id;
}

export async function downloadEvidence(id: string) {
  const { url } = await api<{ url: string }>(`/documents/${id}/download-url`);
  window.location.assign(privateFileUrl(url, id, 'download'));
}

export async function loadEvidencePreview(id: string, signal: AbortSignal) {
  const { url, mime, filename } = await api<{ url: string; mime: string; filename: string }>(`/documents/${id}/download-url`, { signal });
  const response = await fetch(privateFileUrl(url, id, 'download'), { credentials: 'same-origin', redirect: 'error', signal });
  if (!response.ok) throw new Error('The evidence could not be loaded for preview.');
  const bytes = await response.blob();
  const blob = bytes.type === mime ? bytes : new Blob([bytes], { type: mime });
  return { blob, mime, filename };
}

function decimalInput(input: string) {
  const value = input.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(value) ? value : null;
}

export function quantityInput(text: string) {
  const value = decimalInput(text);
  const scaled = value === null ? null : toThousandths(value);
  return scaled && scaled.length <= 15 ? scaled : null;
}

export function moneyInput(text: string, currency: string) {
  const value = decimalInput(text);
  const minor = value === null ? null : toMinor(value, currency);
  return minor && minor.length <= 15 ? minor : null;
}

export function decimalValue(value: string, digits: number) {
  if (!digits) return value;
  const padded = value.padStart(digits + 1, '0');
  return `${padded.slice(0, -digits)}.${padded.slice(-digits)}`;
}

export const moneyValue = (minor: string, currency: string) => decimalValue(minor, currencyDigits(currency));

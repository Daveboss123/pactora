import type {
  ActivityRecord,
  AuditOrder,
  ChainDiagnostics,
  CreatedInvitation,
  DocumentRecord,
  Invitation,
  InvoiceRecord,
  Me,
  Member,
  NotificationRecord,
  Organization,
  OrderDetail,
  OrderSummary,
  Profile,
  ReceiptRecord,
  ReconciliationRecord,
  Relationship,
  Role,
  SupplierRow,
  Terms,
  WorkItem
} from './types';

const BASE = '/api/v1';

export type FieldIssue = { path?: (string | number)[]; message: string };

/** A structured error from the API. `message` is safe to show to the user. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly issues: FieldIssue[];

  constructor(status: number, code: string, message: string, requestId?: string, issues: FieldIssue[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.issues = issues;
  }
}

type Query = Record<string, string | number | boolean | undefined>;

function queryString(query?: Query) {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const serialised = params.toString();
  return serialised ? `?${serialised}` : '';
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function errorFrom(response: Response, body: unknown) {
  const envelope = (body as { error?: { code?: string; message?: string; requestId?: string; issues?: FieldIssue[] } } | null)?.error;
  const provider = body as { code?: string; message?: string } | null;
  const code = envelope?.code ?? provider?.code ?? `HTTP_${response.status}`;
  const message = response.status === 429
    ? 'Too many requests were sent in a short time. Wait a moment, then try again.'
    : envelope?.message ?? provider?.message ?? 'The request could not be completed. Please try again.';
  return new ApiError(response.status, code, message, envelope?.requestId, envelope?.issues ?? []);
}

export type ApiRequest = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
  idempotencyKey?: string;
};

/** Calls a JSON API route and unwraps `{ data }`. Throws `ApiError` on failure. */
export async function api<T>(path: string, request: ApiRequest = {}): Promise<T> {
  const { method = 'GET', body, query, signal, idempotencyKey } = request;
  const response = await fetch(`${BASE}${path}${queryString(query)}`, {
    method,
    signal,
    credentials: 'same-origin',
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = await readBody(response);
  if (!response.ok) throw errorFrom(response, payload);
  return (payload as { data: T } | null)?.data as T;
}

/**
 * Calls a Better Auth provider route. These responses use the provider's own
 * shape rather than `{ data }`, so successful bodies are returned untouched.
 */
export async function authRequest<T = unknown>(operation: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE}/auth/${operation}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = await readBody(response);
  if (!response.ok) throw errorFrom(response, payload);
  return payload as T;
}

export const me = () => api<Me>('/me');

export const listOrganizations = () => api<Organization[]>('/organizations');

export const createOrganization = (input: { mode: Organization['mode']; profile: Profile }) =>
  api<{ id: string; profile: Profile; mode: Organization['mode']; scopedOrderId: string | null }>('/organizations', {
    method: 'POST',
    body: input
  });

export const getOrganization = (orgId: string) => api<Organization>(`/organizations/${orgId}`);

export const updateOrganization = (orgId: string, profile: Profile) =>
  api<{ id: string; profile: Profile }>(`/organizations/${orgId}`, { method: 'PATCH', body: profile });

export const listMembers = (orgId: string) => api<Member[]>(`/organizations/${orgId}/members`);

export const updateMember = (orgId: string, userId: string, input: { role: Role; active: boolean }) =>
  api<{ userId: string; role: Role; active: boolean }>(`/organizations/${orgId}/members/${userId}`, {
    method: 'PATCH',
    body: input
  });

export const listWorkQueue = (orgId: string, query?: { after?: string; limit?: number }) =>
  api<WorkItem[]>(`/organizations/${orgId}/work-queue`, { query });

export const listOrders = (
  orgId: string,
  query?: { after?: string; limit?: number; agreement?: string; q?: string; sort?: 'id' | 'newest' | 'oldest'; side?: 'buyer' | 'supplier' }
) => api<OrderSummary[]>('/purchase-orders', { query: { orgId, ...query } });

export const getOrder = (orderId: string, orgId?: string) =>
  api<OrderDetail>(`/purchase-orders/${orderId}`, { query: orgId ? { orgId } : undefined });

export const listReceipts = (orderId: string) => api<ReceiptRecord[]>(`/purchase-orders/${orderId}/receipts`);

export const listInvoices = (orderId: string, query?: { after?: string; limit?: number }) =>
  api<InvoiceRecord[]>(`/purchase-orders/${orderId}/invoices`, { query });

export const listReconciliations = (orderId: string, query?: { after?: string; limit?: number }) =>
  api<ReconciliationRecord[]>(`/purchase-orders/${orderId}/reconciliations`, { query });

export const listActivity = (orderId: string, query?: { after?: string; limit?: number; action?: string }) =>
  api<ActivityRecord[]>(`/purchase-orders/${orderId}/activity`, { query });

export const listDocuments = (orderId: string, query?: { after?: string; limit?: number }) =>
  api<DocumentRecord[]>(`/purchase-orders/${orderId}/documents`, { query });

export const listNotifications = (query?: { after?: string; limit?: number }) =>
  api<NotificationRecord[]>('/notifications', { query });

export const markNotificationRead = (noticeId: string) =>
  api<{ id: string; read_at: string }>(`/notifications/${noticeId}/read`, { method: 'PATCH' });

export const updateDraft = (
  orderId: string,
  input: { orgId: string; draftRevision: number; terms: Terms; supplierId?: string | null }
) => api<{ id: string; draftRevision: number }>(`/purchase-orders/${orderId}/draft`, { method: 'PATCH', body: input });

export const createOrder = (input: { orgId: string; supplierId?: string | null; terms: Terms }) =>
  api<{ id: string }>('/purchase-orders', { method: 'POST', body: input });

export const listRelationships = (orgId: string, query?: { after?: string; limit?: number }) =>
  api<Relationship[]>(`/organizations/${orgId}/relationships`, { query });

export const listSuppliers = (orgId: string, query?: { after?: string; limit?: number }) =>
  api<SupplierRow[]>(`/organizations/${orgId}/suppliers`, { query });

export const chainDiagnostics = (orgId: string) => api<ChainDiagnostics>(`/organizations/${orgId}/chain-diagnostics`);

export const claimInvitation = (input: { token: string; existingOrgId?: string; profile?: Profile; lightweight?: boolean }) =>
  api<{ organizationId: string | null; orderId: string | null; relationshipId: string | null }>('/invitations/claim', {
    method: 'POST',
    body: input
  });

export type InvitationInput =
  | { kind: 'supplier'; email: string; orderId?: string; hours?: number; sendEmail?: boolean }
  | { kind: 'member'; email: string; role: Exclude<Role, 'owner'>; hours?: number; sendEmail?: boolean }
  | { kind: 'auditor'; email: string; orderId: string; hours?: number; sendEmail?: boolean };

export const listInvitations = (
  orgId: string,
  query?: { after?: string; limit?: number; status?: 'PENDING' | 'CLAIMED' | 'EXPIRED' | 'REVOKED' }
) => api<Invitation[]>(`/organizations/${orgId}/invitations`, { query });

export const createInvitation = (orgId: string, input: InvitationInput) =>
  api<CreatedInvitation>(`/organizations/${orgId}/invitations`, { method: 'POST', body: input });

export const reissueInvitation = (orgId: string, inviteId: string, input?: { hours?: number; sendEmail?: boolean }) =>
  api<CreatedInvitation>(`/organizations/${orgId}/invitations/${inviteId}/reissue`, {
    method: 'POST',
    body: input ?? {}
  });

export const revokeInvitation = (orgId: string, inviteId: string) =>
  api<{ id: string; revoked: true }>(`/organizations/${orgId}/invitations/${inviteId}/revoke`, { method: 'POST', body: {} });

export const listAuditOrders = (query?: { after?: string; limit?: number }) => api<AuditOrder[]>('/audit-orders', { query });

export type OrderAuditor = { user_id: string; active: boolean };

export const listOrderAuditors = (orderId: string, orgId: string) =>
  api<OrderAuditor[]>(`/purchase-orders/${orderId}/auditors`, { query: { orgId } });

export const revokeOrderAuditor = (orderId: string, userId: string, orgId: string) =>
  api<{ userId: string; active: false }>(`/purchase-orders/${orderId}/auditors/${userId}`, { method: 'DELETE', body: { orgId } });

export const unlinkWallet = (walletId: string) => api<{ id: string; active: false }>(`/wallets/${walletId}`, { method: 'DELETE' });

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export function isUnauthorised(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.code === 'AUTH_REQUIRED');
}

export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.code === 'FORBIDDEN' || error.code === 'SCOPED_ORGANIZATION');
}

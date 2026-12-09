export type Role =
  | 'owner'
  | 'admin'
  | 'purchasing'
  | 'receiver'
  | 'finance'
  | 'supplier_admin'
  | 'supplier_operator'
  | 'auditor';

export type OrgMode = 'buyer' | 'supplier' | 'both';

export type Profile = {
  name: string;
  country: string;
  businessType: string;
  currency: string;
  timezone: string;
};

export type Organization = {
  id: string;
  profile: Profile;
  mode: OrgMode;
  role: Role;
  scoped_order_id: string | null;
  chain_key: string | null;
  chain_revision: number;
  sync_conflict: boolean;
  owner_binding_id?: string | null;
  next_owner_binding_id?: string | null;
  recovery_binding_id?: string | null;
};

export type WalletBinding = {
  id: string;
  address: string;
  linked_at: string;
  active: boolean;
};

export type Me = {
  id: string;
  email: string;
  name: string;
  wallets: WalletBinding[];
};

export type Member = {
  user_id: string;
  name: string;
  role: Role;
  active: boolean;
};

export type InvitationKind = 'supplier' | 'member' | 'auditor';

export type InvitationStatus = 'PENDING' | 'CLAIMED' | 'EXPIRED' | 'REVOKED';

export type Invitation = {
  id: string;
  email: string;
  kind: InvitationKind;
  order_id: string | null;
  invited_role: Role | null;
  expires_at: string;
  last_sent_at: string | null;
  status: InvitationStatus;
};

/** The token is returned only when an invitation is created or reissued. */
export type CreatedInvitation = {
  id: string;
  token: string;
  expiresAt: string;
  delivery: 'SENT' | 'NOT_REQUESTED' | 'UNAVAILABLE';
};

export type AuditOrder = { id: string; public_reference: string; agreement: AgreementStatus };

export type AgreementStatus =
  | 'DRAFT'
  | 'PENDING_SUPPLIER'
  | 'AMENDMENT_PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'COMPLETED';

export type FulfillmentStatus = 'NOT_STARTED' | 'PARTIALLY_RECEIVED' | 'RECEIVED';

export type ReconciliationStatus = 'NOT_STARTED' | 'MATCHED' | 'MISMATCH_FOUND' | 'UNDER_REVIEW' | 'RESOLUTION_PENDING' | 'RESOLVED';

export type IntentState = 'PREPARED' | 'AWAITING_SIGNATURE' | 'SUBMITTED' | 'UNKNOWN' | 'FAILED' | 'CONFIRMED' | 'EXPIRED';

export type OrderSummary = {
  id: string;
  buyer_id: string;
  supplier_id: string | null;
  public_reference: string;
  agreement: AgreementStatus;
  revision: number;
  version: number;
  created_at: string;
  updated_at: string;
  sync_conflict: boolean;
};

export type WorkItem = {
  id: string;
  public_reference: string;
  agreement: AgreementStatus;
  revision: number;
  updated_at: string;
  sync_conflict: boolean;
  side: 'buyer' | 'supplier';
  own_pending_signature: boolean;
  supplier_decision_needed: boolean;
  amendment_decision_needed: boolean;
  final_decision_needed: boolean;
  unacknowledged_receipts: number;
  open_discrepancies: number;
  unread_notifications: number;
};

export type Relationship = {
  id: string;
  buyer_id: string;
  supplier_id: string;
  created_at: string;
  counterparty: Profile;
  side: 'buyer' | 'supplier';
  scoped_order_id: string | null;
};

export type SupplierRow = {
  id: string;
  supplier_id: string;
  profile: Profile;
  scoped_order_id: string | null;
};

export type TermLine = {
  sku: string;
  description: string;
  unit: string;
  quantity: string;
  unitPriceMinor: string;
};

export type Terms = {
  currency: string;
  dueDate: string;
  notes?: string;
  lines: TermLine[];
};

export type ReceiptLine = {
  sku: string;
  unit: string;
  delivered: string;
  accepted: string;
  damaged: string;
  rejected: string;
};

export type ReceiptBody = {
  reference: string;
  date: string;
  notes?: string;
  documents?: string[];
  lines: ReceiptLine[];
};

export type ReceiptRecord = {
  id: string;
  body: ReceiptBody;
  digest: string;
  acknowledged_by: string | null;
  contest_id: string | null;
  decided_by: string | null;
};

export type Artifact<T> = {
  id: string;
  body: T;
  commitment: string;
  version: number;
  kind: string;
};

export type PendingTerms = {
  id: string;
  body: Terms;
  version: number;
  commitment: string;
  org_id: string;
};

export type TerminalRecord = {
  operation: string;
  org_id: string;
  body: Record<string, unknown>;
  commitment: string;
};

export type InvoiceLine = {
  sku: string;
  orderSku?: string;
  unit: string;
  quantity: string;
  unitPriceMinor: string;
  taxMinor: string;
  lineTotalMinor: string;
};

export type InvoiceBody = {
  number: string;
  date: string;
  currency: string;
  subtotalMinor: string;
  taxMinor: string;
  feeMinor: string;
  totalMinor: string;
  documentId?: string;
  lines: InvoiceLine[];
};

export type InvoiceRecord = {
  id: string;
  version: number;
  body: InvoiceBody;
  current: boolean;
  supersedes_id: string | null;
  revision_reason: string | null;
  created_at: string;
};

export type ComparisonIssue = {
  key: string;
  type: string;
  expected: string;
  observed: string;
  sources: string[];
};

export type ReconciliationRecord = {
  id: string;
  invoice_id: string;
  terms_id: string;
  receipt_ids: string[];
  invoice_basis: string[];
  result: { status: 'MATCHED' | 'MISMATCH_FOUND'; issues: ComparisonIssue[] };
  reviewed: boolean;
  created_at: string;
};

export type ActivityRecord = {
  id: string;
  order_id: string | null;
  org_id: string | null;
  action: string;
  subject: string | null;
  tx_hash: string | null;
  block_height: number | null;
  created_at: string;
  receipt?: unknown;
  tx_index?: number;
  event_index?: number;
};

export type NotificationRecord = {
  id: string;
  kind: string;
  order_id: string;
  read_at: string | null;
  created_at: string;
};

export type DocumentRecord = {
  id: string;
  filename: string;
  mime: 'application/pdf' | 'image/png' | 'image/jpeg';
  size: number;
  sha256: string;
  ready: boolean;
  created_at: string;
};

export type OrderDetail = {
  id: string;
  organizationId: string;
  buyerId: string;
  supplierId: string | null;
  chainKey: string | null;
  reference: string;
  agreement: AgreementStatus;
  revision: number;
  version: number;
  syncConflict: boolean;
  draft?: Terms;
  draftRevision?: number;
  terms: Artifact<Terms> | null;
  versions: { id: string; kind: string; version: number; commitment: string }[];
  pendingTerms: PendingTerms | null;
  terminal: TerminalRecord | null;
  fulfillment: FulfillmentStatus;
  reconciliation: ReconciliationStatus;
};

export type ChainDiagnostics = {
  chainId: string;
  realm: string;
  cursor: {
    next_height: number;
    observed_tip: number;
    last_block_at: string | null;
    last_poll_at: string | null;
    last_poll_error_at: string | null;
    lag_blocks: number;
  } | null;
  intents: { state: IntentState; count: number }[];
  conflicts: { id: string; revision: number; agreement: string }[] | { orders: number; organizations: number };
  organizationConflict: boolean | null;
};

export type Page<T> = {
  rows: T[];
  /** Cursor for the next page, absent when the last page was returned. */
  after?: string;
};

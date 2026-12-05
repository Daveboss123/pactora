CREATE TABLE "user" (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL DEFAULT false, image text,
  "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL
);
CREATE TABLE "session" (
  id text PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL, "ipAddress" text, "userAgent" text,
  "userId" text NOT NULL REFERENCES "user" ON DELETE CASCADE
);
CREATE INDEX sessions_user ON "session" ("userId");
CREATE TABLE account (
  id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES "user" ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz, scope text, password text,
  "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL, UNIQUE ("providerId", "accountId")
);
CREATE INDEX accounts_user ON account ("userId");
CREATE TABLE verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL,
  "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL
);
CREATE INDEX verification_identifier ON verification (identifier);

CREATE DOMAIN opaque_id AS text CHECK (VALUE ~ '^[a-f0-9]{32}$');
CREATE DOMAIN digest_hex AS text CHECK (VALUE ~ '^[a-f0-9]{64}$');
CREATE DOMAIN member_role AS text CHECK (VALUE IN ('owner','admin','purchasing','receiver','finance','supplier_admin','supplier_operator','auditor'));

CREATE TABLE organizations (
  id opaque_id PRIMARY KEY, profile jsonb NOT NULL, mode text NOT NULL CHECK (mode IN ('buyer','supplier','both')),
  scoped_order_id opaque_id, chain_key text UNIQUE, chain_revision integer NOT NULL DEFAULT 0,
  sync_conflict boolean NOT NULL DEFAULT false,
  created_by text NOT NULL REFERENCES "user", created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memberships (
  org_id opaque_id REFERENCES organizations, user_id text REFERENCES "user", role member_role NOT NULL,
  active boolean NOT NULL DEFAULT true, PRIMARY KEY (org_id, user_id)
);
CREATE INDEX memberships_user ON memberships (user_id) WHERE active;
CREATE TABLE wallet_bindings (
  id opaque_id PRIMARY KEY, user_id text NOT NULL REFERENCES "user", chain_id text NOT NULL,
  address text NOT NULL, linked_at timestamptz NOT NULL DEFAULT now(), UNIQUE (chain_id,address)
);
CREATE TABLE signatories (
  org_id opaque_id REFERENCES organizations, binding_id opaque_id REFERENCES wallet_bindings,
  role member_role NOT NULL, active boolean NOT NULL DEFAULT true, tx_hash digest_hex NOT NULL,
  PRIMARY KEY (org_id, binding_id)
);
CREATE TABLE relationships (
  id opaque_id PRIMARY KEY, buyer_id opaque_id NOT NULL REFERENCES organizations,
  supplier_id opaque_id NOT NULL REFERENCES organizations, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_id <> supplier_id), UNIQUE (buyer_id, supplier_id)
);
CREATE TABLE orders (
  id opaque_id PRIMARY KEY, buyer_id opaque_id NOT NULL REFERENCES organizations,
  supplier_id opaque_id REFERENCES organizations, chain_key text UNIQUE, public_reference text NOT NULL,
  creator_id text NOT NULL REFERENCES "user", created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  agreement text NOT NULL DEFAULT 'DRAFT' CHECK (agreement IN ('DRAFT','PENDING_SUPPLIER','AMENDMENT_PENDING','ACCEPTED','DECLINED','CANCELLED','COMPLETED')),
  revision integer NOT NULL DEFAULT 0, version integer NOT NULL DEFAULT 0, draft_revision integer NOT NULL DEFAULT 1,
  draft jsonb NOT NULL, terms_id opaque_id, pending_amendment opaque_id, terminal_intent opaque_id,
  sync_conflict boolean NOT NULL DEFAULT false, CHECK (buyer_id <> supplier_id), UNIQUE (buyer_id, public_reference)
);
ALTER TABLE organizations ADD FOREIGN KEY (scoped_order_id) REFERENCES orders;
CREATE INDEX orders_buyer ON orders (buyer_id,id);
CREATE INDEX orders_supplier ON orders (supplier_id,id);
CREATE TABLE invitations (
  id opaque_id PRIMARY KEY, org_id opaque_id NOT NULL REFERENCES organizations, email text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('supplier','member')),
  order_id opaque_id REFERENCES orders, invited_role member_role,
  token_hash digest_hex NOT NULL UNIQUE, expires_at timestamptz NOT NULL, used_at timestamptz, revoked_at timestamptz,
  created_by text NOT NULL REFERENCES "user", CHECK ((kind = 'member') = (invited_role IS NOT NULL))
);
CREATE INDEX invitations_org ON invitations (org_id,id);

CREATE TABLE chain_intents (
  id opaque_id PRIMARY KEY, chain_id text NOT NULL, realm_path text NOT NULL, actor_address text NOT NULL,
  actor_user_id text NOT NULL REFERENCES "user", org_id opaque_id REFERENCES organizations, order_id opaque_id REFERENCES orders,
  scope text NOT NULL, operation text NOT NULL, revision integer NOT NULL, args jsonb NOT NULL, metadata jsonb NOT NULL DEFAULT '{}',
  fingerprint digest_hex NOT NULL, idempotency_key text NOT NULL,
  state text NOT NULL CHECK (state IN ('PREPARED','AWAITING_SIGNATURE','SUBMITTED','UNKNOWN','CONFIRMED','FAILED')),
  submitted_hash digest_hex, tx_hash digest_hex, block_height bigint, failure text,
  sign_until timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (actor_user_id, idempotency_key)
);
CREATE INDEX intents_order ON chain_intents (order_id,state,revision);
CREATE INDEX intents_scope ON chain_intents (scope,state,revision);
CREATE INDEX intents_waiting ON chain_intents (chain_id,realm_path,updated_at) WHERE state = 'SUBMITTED';
CREATE TABLE chain_cursors (
  chain_id text NOT NULL, realm_path text NOT NULL, next_height bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (chain_id,realm_path)
);
CREATE TABLE chain_operations (
  chain_id text NOT NULL, realm_path text NOT NULL, tx_hash digest_hex NOT NULL,
  event_index integer NOT NULL, block_height bigint NOT NULL, tx_index integer NOT NULL, block_time timestamptz NOT NULL,
  op_id opaque_id NOT NULL, actor_address text NOT NULL, receipt text NOT NULL, disposition text NOT NULL,
  PRIMARY KEY (chain_id,realm_path,tx_hash,event_index), UNIQUE (chain_id,realm_path,actor_address,op_id)
);
CREATE INDEX chain_operations_height ON chain_operations (chain_id,realm_path,block_height,tx_index,event_index);

CREATE TABLE artifacts (
  id opaque_id PRIMARY KEY, order_id opaque_id NOT NULL REFERENCES orders, kind text NOT NULL,
  version integer NOT NULL, commitment digest_hex NOT NULL, salt digest_hex NOT NULL,
  canonical text NOT NULL, body jsonb NOT NULL, confirmed_by opaque_id REFERENCES chain_intents,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX artifacts_order ON artifacts (order_id,kind,version);
ALTER TABLE orders ADD FOREIGN KEY (terms_id) REFERENCES artifacts;
ALTER TABLE orders ADD FOREIGN KEY (pending_amendment) REFERENCES chain_intents;
ALTER TABLE orders ADD FOREIGN KEY (terminal_intent) REFERENCES chain_intents;
CREATE TABLE receipts (
  id opaque_id PRIMARY KEY REFERENCES artifacts, order_id opaque_id NOT NULL REFERENCES orders,
  acknowledged_by opaque_id REFERENCES chain_intents
);
CREATE INDEX receipts_order ON receipts (order_id,id);
CREATE TABLE invoices (
  id opaque_id PRIMARY KEY, order_id opaque_id NOT NULL REFERENCES orders, buyer_id opaque_id NOT NULL REFERENCES organizations,
  supplier_id opaque_id NOT NULL REFERENCES organizations, normalized_number text NOT NULL, version integer NOT NULL DEFAULT 1,
  body jsonb NOT NULL, created_by text NOT NULL REFERENCES "user", created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoices_duplicates ON invoices (supplier_id,buyer_id,normalized_number);
CREATE INDEX invoices_order ON invoices (order_id,id);
CREATE TABLE reconciliations (
  id opaque_id PRIMARY KEY, order_id opaque_id NOT NULL REFERENCES orders, invoice_id opaque_id NOT NULL REFERENCES invoices,
  terms_id opaque_id NOT NULL REFERENCES artifacts, receipt_ids jsonb NOT NULL, invoice_basis jsonb NOT NULL, result jsonb NOT NULL,
  created_by text NOT NULL REFERENCES "user", confirmed_by text REFERENCES "user", created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reconciliations_order ON reconciliations (order_id, created_at DESC);
CREATE TABLE discrepancies (
  id opaque_id PRIMARY KEY REFERENCES artifacts, order_id opaque_id NOT NULL REFERENCES orders,
  opened_by opaque_id NOT NULL REFERENCES organizations, last_org opaque_id NOT NULL REFERENCES organizations,
  reconciliation_id opaque_id REFERENCES reconciliations, resolved boolean NOT NULL DEFAULT false,
  responded boolean NOT NULL DEFAULT false, pending_resolution opaque_id REFERENCES chain_intents
);
CREATE INDEX discrepancies_order ON discrepancies (order_id,id);

CREATE TABLE documents (
  id opaque_id PRIMARY KEY, order_id opaque_id NOT NULL REFERENCES orders, owner_org opaque_id NOT NULL REFERENCES organizations,
  filename text NOT NULL, mime text NOT NULL, size integer NOT NULL CHECK (size BETWEEN 1 AND 5242880),
  sha256 digest_hex NOT NULL, ready boolean NOT NULL DEFAULT false,
  uploaded_by text NOT NULL REFERENCES "user", created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_order ON documents (order_id,id);
CREATE TABLE activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id opaque_id REFERENCES orders,
  org_id opaque_id REFERENCES organizations, user_id text REFERENCES "user", action text NOT NULL,
  subject opaque_id, tx_hash digest_hex, block_height bigint, chain_op_id opaque_id, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_order ON activity (order_id,id DESC);
CREATE INDEX activity_org ON activity (org_id,id DESC);
CREATE FUNCTION activity_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'activity is append only'; END;
$$;
CREATE TRIGGER no_activity_changes BEFORE UPDATE OR DELETE OR TRUNCATE ON activity FOR EACH STATEMENT EXECUTE FUNCTION activity_is_append_only();
CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id text NOT NULL REFERENCES "user",
  activity_id bigint NOT NULL REFERENCES activity, kind text NOT NULL, order_id opaque_id REFERENCES orders,
  read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (user_id,activity_id),
  email_sent_at timestamptz, email_due_at timestamptz NOT NULL DEFAULT now(), email_attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX notifications_user ON notifications (user_id,id DESC);
CREATE INDEX notification_outbox ON notifications (email_due_at,id) WHERE email_sent_at IS NULL AND email_attempts < 6;

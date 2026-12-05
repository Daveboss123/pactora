ALTER TABLE chain_intents DROP CONSTRAINT chain_intents_state_check;
ALTER TABLE chain_intents ADD CHECK (state IN ('PREPARED','AWAITING_SIGNATURE','SUBMITTED','UNKNOWN','CONFIRMED','FAILED','EXPIRED'));
ALTER TABLE chain_intents ADD COLUMN retire_requested_at timestamptz;
ALTER TABLE chain_cursors ADD COLUMN last_block_at timestamptz;
ALTER TABLE chain_cursors ADD COLUMN observed_tip bigint;
ALTER TABLE chain_cursors ADD COLUMN last_poll_at timestamptz;
ALTER TABLE chain_cursors ADD COLUMN last_poll_error_at timestamptz;
CREATE TABLE chain_tx_observations (
  chain_id text NOT NULL, realm_path text NOT NULL, tx_hash digest_hex NOT NULL,
  block_height bigint NOT NULL, failed boolean NOT NULL,
  PRIMARY KEY (chain_id,realm_path,tx_hash)
);
CREATE TABLE chain_attempts (
  intent_id opaque_id NOT NULL REFERENCES chain_intents, tx_hash digest_hex NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT now(), block_height bigint,
  outcome text CHECK (outcome IN ('EXPECTED','CHAIN_REJECTED','OTHER_TRANSACTION')),
  PRIMARY KEY (intent_id,tx_hash)
);
CREATE INDEX chain_attempt_hash ON chain_attempts(tx_hash) WHERE outcome IS NULL;
CREATE INDEX chain_ops_target ON chain_operations(chain_id,realm_path,(split_part(receipt,'|',6)),block_height,tx_index,event_index);

ALTER TABLE wallet_bindings ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE organizations ADD COLUMN owner_binding_id opaque_id REFERENCES wallet_bindings;
ALTER TABLE organizations ADD COLUMN next_owner_binding_id opaque_id REFERENCES wallet_bindings;
ALTER TABLE organizations ADD COLUMN recovery_binding_id opaque_id REFERENCES wallet_bindings;
UPDATE organizations o SET owner_binding_id=s.binding_id FROM signatories s WHERE s.org_id=o.id AND s.active AND s.role='owner';

ALTER TABLE invitations DROP CONSTRAINT invitations_kind_check;
ALTER TABLE invitations ADD CHECK (kind IN ('supplier','member','auditor'));
ALTER TABLE invitations ADD CHECK (kind <> 'auditor' OR order_id IS NOT NULL);
ALTER TABLE invitations ADD COLUMN last_sent_at timestamptz;
CREATE TABLE order_auditors (
  order_id opaque_id NOT NULL REFERENCES orders, user_id text NOT NULL REFERENCES "user",
  granting_org opaque_id NOT NULL REFERENCES organizations, active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (order_id,user_id,granting_org)
);
CREATE INDEX order_audit_user ON order_auditors(user_id,order_id) WHERE active;

ALTER TABLE receipts ADD COLUMN contest_id opaque_id;
ALTER TABLE receipts ADD COLUMN decided_by opaque_id REFERENCES chain_intents;
ALTER TABLE invoices ADD COLUMN supersedes_id opaque_id UNIQUE REFERENCES invoices;
ALTER TABLE invoices ADD COLUMN current boolean NOT NULL DEFAULT true;
ALTER TABLE invoices ADD COLUMN revision_reason text;
ALTER TABLE reconciliations ADD COLUMN duplicate_basis jsonb NOT NULL DEFAULT '[]';
ALTER TABLE documents ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX documents_pending ON documents(updated_at,id) WHERE NOT ready;

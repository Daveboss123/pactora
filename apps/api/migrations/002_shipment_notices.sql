-- A supplier's expected shipment is a private operational statement, not an acknowledgement of receipt.
CREATE TABLE shipment_notices (
  id opaque_id PRIMARY KEY, order_id opaque_id NOT NULL REFERENCES orders,
  org_id opaque_id NOT NULL REFERENCES organizations, created_by text NOT NULL REFERENCES "user",
  reference text NOT NULL, expected_on date NOT NULL, notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shipment_notices_order ON shipment_notices (order_id, id);

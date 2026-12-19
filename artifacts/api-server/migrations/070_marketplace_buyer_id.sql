-- 070: marketplace participant identity
-- Orders and deals record the authenticated buyer user id at creation.
-- buyer_email remains contact data and is not copied into buyer_id.
-- Existing rows stay NULL so email cannot be treated as a historical identity.

ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS buyer_id TEXT;
ALTER TABLE marketplace_deals ADD COLUMN IF NOT EXISTS buyer_id TEXT;

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_buyer
  ON marketplace_orders (buyer_id);

CREATE INDEX IF NOT EXISTS idx_marketplace_deals_buyer
  ON marketplace_deals (buyer_id);

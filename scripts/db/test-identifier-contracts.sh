#!/usr/bin/env bash
# Focused PostgreSQL contract safeguard for demonstrated identifier defects.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/db/required-migrations.sh
source "$ROOT/scripts/db/required-migrations.sh"

PASS=0
FAIL=0
ok() { echo "  ✅ $*"; PASS=$((PASS + 1)); }
bad() { echo "  ❌ $*"; FAIL=$((FAIL + 1)); }

echo "══ Identifier contract safeguard"

MIG="$ROOT/artifacts/api-server/migrations"
for f in \
  063_contracts_case_id_text.sql \
  064_client_invoices_client_id_uuid.sql \
  065_case_hearings_schema_authority.sql \
  066_invoice_payments_invoice_id_text.sql \
  067_client_case_links_office_client_id.sql \
  068_clients_deleted_at_store_case_office.sql \
  069_case_messages_schema_authority.sql \
  070_marketplace_buyer_id.sql \
  071_office_members_self_read.sql \
  072_documents_case_upload_columns.sql \
  073_portal_token_office_backfill.sql
do
  [[ -f "$MIG/$f" ]] && ok "migration present: $f" || bad "migration missing: $f"
done

grep -q 'caseId:      text("case_id")' "$ROOT/lib/db/src/schema/contracts.ts" \
  && ok "drizzle contracts.caseId is text" || bad "drizzle contracts.caseId is not text"
grep -q 'clientId:             uuid("client_id")' "$ROOT/lib/db/src/schema/invoices.ts" \
  && ok "drizzle client_invoices.clientId is uuid" || bad "drizzle client_invoices.clientId is not uuid"
grep -q 'caseBelongsToOffice' "$ROOT/artifacts/api-server/src/modules/legal-core/contracts.ts" \
  && ok "contract writes check case office ownership" || bad "contract writes do not check case ownership"
grep -q 'الموكل غير موجود' "$ROOT/artifacts/api-server/src/modules/financial/invoices.ts" \
  && ok "invoice create rejects a client outside the office" || bad "invoice create does not reject a foreign client"
grep -q 'pg_input_is_valid' "$MIG/064_client_invoices_client_id_uuid.sql" \
  && ok "064 checks PostgreSQL uuid input semantics" || bad "064 does not use PostgreSQL uuid input semantics"
grep -q 'FROM contracts WHERE case_id = ${caseId}' "$ROOT/artifacts/api-server/src/modules/legal-core/cases.ts" \
  && ok "case hub reads contracts by text case id" || bad "case hub still skips non-UUID case contract reads"
grep -q 'cl.id = ci.client_id' "$ROOT/artifacts/api-server/src/modules/financial/financial-completions.ts" \
  && ok "financial completions join invoices on uuid client id" || bad "financial completions still join invoice client id as text"
grep -q 'c.id = i.client_id' "$ROOT/artifacts/api-server/src/cron/emailCron.ts" \
  && ok "invoice reminder cron joins clients on uuid client id" || bad "invoice reminder cron still joins invoice client id as text"
grep -q 'WHERE id = ${String(invoice.id)} AND office_id = ${tenantId}' "$ROOT/artifacts/api-server/src/modules/financial/invoices.ts" \
  && ok "invoice create reads view_token by text invoice id" || bad "invoice create still casts client_invoices.id to uuid"
if grep -n 'FROM client_invoices' -A 3 "$ROOT/artifacts/api-server/src/modules/financial/invoices.ts" | grep -q 'id = ${String(req.params.id)}::uuid'; then
  bad "an invoice route still casts client_invoices.id to uuid"
else
  ok "invoice routes compare client_invoices.id as text"
fi
if grep -n 'UPDATE client_invoices' -A 6 "$ROOT/artifacts/api-server/src/modules/financial/invoices.ts" | grep -q 'id = ${String(req.params.id)}::uuid'; then
  bad "an invoice update still casts client_invoices.id to uuid"
else
  ok "invoice updates compare client_invoices.id as text"
fi
grep -q 'case_id, done, created_at' "$ROOT/artifacts/api-server/src/modules/legal-core/cases.ts" \
  && ok "hearing reminder insert carries case_id" || bad "hearing reminder insert omits case_id"
grep -q 'office_id=${TEST_OFFICE}' "$ROOT/artifacts/api-server/src/modules/platform/engineering.ts" \
  && ok "engineering invoice update compares office_id as text" || bad "engineering invoice update still casts office_id to uuid"
if grep -n 'invoice_payments' -A 4 "$ROOT/artifacts/api-server/src/modules/financial/invoices.ts" | grep -q 'req.params.id)}::uuid'; then
  bad "a payment query still casts the invoice id to uuid"
else
  ok "payment queries compare invoice id as text"
fi

DB="adala_contract_guard_$$"
cleanup() {
  sudo -u postgres psql -c "DROP DATABASE IF EXISTS \"$DB\";" >/dev/null 2>&1 || true
  sudo -u postgres psql -d "$DB" -c "DROP OWNED BY \"adala_contract_login_$$\";" >/dev/null 2>&1 || true
  sudo -u postgres psql -c "DROP ROLE IF EXISTS \"adala_contract_login_$$\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$DB\";" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$DB\";" >/dev/null

while IFS= read -r base; do
  if ! sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/$base" >/tmp/contract-guard-apply.log 2>&1; then
    bad "migration failed: $base"
    tail -20 /tmp/contract-guard-apply.log
    echo "  RESULTS: $PASS passed, $FAIL failed"
    exit 1
  fi
done < <(list_required_migrations "$MIG")
ok "required migrations applied through $(list_required_migrations "$MIG" | tail -n 1)"

q() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -At -c "$1"; }

# Fresh 037, before 066, must still create invoice_payments.invoice_id as uuid.
FRESH037="adala_contract_037_$$"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$FRESH037\";" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$FRESH037\";" >/dev/null
while IFS= read -r base; do
  sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$FRESH037" -f "$MIG/$base" >/tmp/contract-guard-037fresh.log 2>&1 || {
    bad "fresh apply failed at $base"
    tail -8 /tmp/contract-guard-037fresh.log
    break
  }
  [[ "$base" == "037_financial_remaining_schema_authority.sql" ]] && break
done < <(list_required_migrations "$MIG")
fresh_type=$(sudo -u postgres psql -d "$FRESH037" -At -c "SELECT data_type FROM information_schema.columns WHERE table_name='invoice_payments' AND column_name='invoice_id'")
[[ "$fresh_type" == "uuid" ]] && ok "fresh 037 creates invoice_payments.invoice_id as uuid" || bad "fresh 037 invoice_id type=$fresh_type"
sudo -u postgres psql -c "DROP DATABASE IF EXISTS \"$FRESH037\";" >/dev/null

# Qualification re-apply: runner restores uuid only for uuid-compatible text, then 066 returns text.
while IFS= read -r base; do
  if [[ "$base" == "037_financial_remaining_schema_authority.sql" ]]; then
    udt=$(q "SELECT udt_name FROM information_schema.columns WHERE table_name='invoice_payments' AND column_name='invoice_id'")
    if [[ "$udt" == "text" ]]; then
      bad_ids=$(q "SELECT COUNT(*) FROM invoice_payments WHERE invoice_id IS NOT NULL AND NOT pg_input_is_valid(invoice_id, 'uuid')")
      if [[ "$bad_ids" != "0" ]]; then
        bad "re-apply prep found non-uuid payment ids before any legacy insert"
        break
      fi
      q "ALTER TABLE invoice_payments ALTER COLUMN invoice_id TYPE uuid USING CASE WHEN invoice_id IS NULL THEN NULL ELSE invoice_id::uuid END" >/dev/null
    fi
  fi
  if ! sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/$base" >/tmp/contract-guard-reapply.log 2>&1; then
    bad "qualification re-apply failed at $base"
    tail -8 /tmp/contract-guard-reapply.log
    break
  fi
done < <(list_required_migrations "$MIG")
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='invoice_payments' AND column_name='invoice_id'")" == "text" ]] \
  && ok "qualification re-apply ends with invoice_payments.invoice_id text" \
  || bad "qualification re-apply did not restore text invoice_id"

[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='cases' AND column_name='id'")" == "text" ]] \
  && ok "cases.id is text" || bad "cases.id is not text"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='clients' AND column_name='id'")" == "uuid" ]] \
  && ok "clients.id is uuid" || bad "clients.id is not uuid"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='contracts' AND column_name='case_id'")" == "text" ]] \
  && ok "contracts.case_id is text" || bad "contracts.case_id is not text"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='client_invoices' AND column_name='client_id'")" == "uuid" ]] \
  && ok "client_invoices.client_id is uuid" || bad "client_invoices.client_id is not uuid"
[[ "$(q "SELECT to_regclass('public.case_hearings') IS NOT NULL")" == "t" ]] \
  && ok "case_hearings exists" || bad "case_hearings missing"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='case_hearings' AND column_name='case_id'")" == "text" ]] \
  && ok "case_hearings.case_id is text" || bad "case_hearings.case_id is not text"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='client_invoices' AND column_name='id'")" == "text" ]] \
  && ok "client_invoices.id is text" || bad "client_invoices.id is not text"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='invoice_payments' AND column_name='invoice_id'")" == "text" ]] \
  && ok "invoice_payments.invoice_id is text" || bad "invoice_payments.invoice_id is not text"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='client_invoices' AND column_name='office_id'")" == "text" ]] \
  && ok "client_invoices.office_id is text" || bad "client_invoices.office_id is not text"

OFFICE_A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
OFFICE_B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'
CASE_A='11111111-1111-4111-8111-111111111111'
CASE_LEGACY='legacy-case-9'
CASE_B='22222222-2222-4222-8222-222222222222'
CLIENT_A='33333333-3333-4333-8333-333333333333'
CLIENT_B='44444444-4444-4444-8444-444444444444'

sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 >/dev/null <<SQL
INSERT INTO cases (id, office_id, title) VALUES
  ('$CASE_A', '$OFFICE_A', 'قضية المكتب أ'),
  ('$CASE_LEGACY', '$OFFICE_A', 'قضية قديمة'),
  ('$CASE_B', '$OFFICE_B', 'قضية المكتب ب');
INSERT INTO clients (id, office_id, full_name) VALUES
  ('$CLIENT_A', '$OFFICE_A', 'موكل أ'),
  ('$CLIENT_B', '$OFFICE_B', 'موكل ب');
INSERT INTO contracts (id, title, case_id, office_id) VALUES
  ('55555555-5555-4555-8555-555555555555', 'عقد ألف', '$CASE_A', '$OFFICE_A'),
  ('66666666-6666-4666-8666-666666666666', 'عقد قديم', '$CASE_LEGACY', '$OFFICE_A');
INSERT INTO client_invoices (id, invoice_number, client_id, office_id, title, items, subtotal, vat_rate, vat_amount, total, currency, status)
VALUES ('inv-a', 'INV-A', '$CLIENT_A', '$OFFICE_A', 'فاتورة أ', '[]', 100, 15, 15, 115, 'SAR', 'draft');
INSERT INTO case_hearings (case_id, office_id, hearing_date, status)
VALUES ('$CASE_A', '$OFFICE_A', NOW() + INTERVAL '2 days', 'scheduled');
INSERT INTO invoice_payments (invoice_id, office_id, amount, method, paid_at, created_at)
VALUES ('inv-a', '$OFFICE_A', 10, 'cash', NOW(), NOW());
SQL

legacy_payment=$(q "SELECT invoice_id FROM invoice_payments WHERE invoice_id = 'inv-a' AND office_id = '$OFFICE_A'")
[[ "$legacy_payment" == "inv-a" ]] && ok "text invoice id inv-a can own a payment row" || bad "legacy payment lookup=$legacy_payment"
q "UPDATE client_invoices SET notes = 'office-text' WHERE id = 'inv-a' AND office_id = '$OFFICE_A'" >/dev/null
office_update=$(q "SELECT id FROM client_invoices WHERE id = 'inv-a' AND office_id = '$OFFICE_A' AND notes = 'office-text'")
[[ "$office_update" == "inv-a" ]] && ok "client_invoices.office_id compares as text" || bad "office text compare=$office_update"
if sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "SELECT id FROM client_invoices WHERE office_id = '$OFFICE_A'::uuid LIMIT 1" >/tmp/contract-guard-office.log 2>&1; then
  bad "uuid cast against client_invoices.office_id unexpectedly succeeded"
else
  grep -q 'operator does not exist' /tmp/contract-guard-office.log && ok "uuid cast against text office_id is a database error" || bad "office uuid cast failed without an operator error"
fi
pay_before=$(q "SELECT COUNT(*) FROM invoice_payments WHERE invoice_id = 'inv-a'")
rls_before=$(q "SELECT relrowsecurity::text||','||relforcerowsecurity::text FROM pg_class WHERE relname='invoice_payments'")
policy_before=$(q "SELECT COALESCE(string_agg(policyname, ',' ORDER BY policyname), '') FROM pg_policies WHERE tablename='invoice_payments'")
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/066_invoice_payments_invoice_id_text.sql" >/tmp/contract-guard-066.log 2>&1 \
  && ok "066 re-apply succeeded" || bad "066 re-apply failed"
rls_after=$(q "SELECT relrowsecurity::text||','||relforcerowsecurity::text FROM pg_class WHERE relname='invoice_payments'")
policy_after=$(q "SELECT COALESCE(string_agg(policyname, ',' ORDER BY policyname), '') FROM pg_policies WHERE tablename='invoice_payments'")
[[ "$rls_before" == "$rls_after" && "$policy_before" == "$policy_after" ]] \
  && ok "066 kept invoice_payments RLS flags and policies ($rls_after; ${policy_after:-none})" \
  || bad "066 changed invoice_payments RLS ($rls_before/$policy_before -> $rls_after/$policy_after)"
pay_after=$(q "SELECT COUNT(*) FROM invoice_payments WHERE invoice_id = 'inv-a'")
[[ "$pay_before" == "1" && "$pay_after" == "1" ]] && ok "066 re-apply preserved the text invoice payment" || bad "066 re-apply changed payment $pay_before -> $pay_after"
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$ROOT/scripts/db/preflight-migration-037.sql" >/tmp/contract-guard-037-preflight.log 2>&1; then
  ok "preflight 037 accepts the post-066 text invoice_id"
else
  bad "preflight 037 rejected the post-066 text invoice_id"
  tail -8 /tmp/contract-guard-037-preflight.log
fi
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/037_financial_remaining_schema_authority.sql" >/tmp/contract-guard-037.log 2>&1; then
  ok "037 re-apply after 066 accepts invoice_payments.invoice_id text"
else
  bad "037 re-apply after 066 failed"
  tail -8 /tmp/contract-guard-037.log
fi
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='invoice_payments' AND column_name='invoice_id'")" == "text" ]] \
  && ok "037 re-apply left invoice_payments.invoice_id as text" \
  || bad "037 re-apply changed invoice_payments.invoice_id"
[[ "$(q "SELECT invoice_id FROM invoice_payments WHERE invoice_id = 'inv-a'")" == "inv-a" ]] \
  && ok "037 re-apply preserved the non-UUID payment id" \
  || bad "037 re-apply changed the inv-a payment"
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -c "ALTER TABLE invoice_payments ALTER COLUMN invoice_id TYPE uuid USING invoice_id::uuid" >/tmp/contract-guard-uuid.log 2>&1; then
  bad "non-UUID payment id was converted to uuid"
else
  [[ "$(q "SELECT invoice_id FROM invoice_payments WHERE notes IS NOT DISTINCT FROM notes AND invoice_id = 'inv-a'")" == "inv-a" ]] \
    && ok "uuid conversion blocked and preserved inv-a" \
    || bad "blocked uuid conversion did not preserve inv-a"
fi

title_a=$(q "SELECT cs.title FROM contracts c JOIN cases cs ON cs.id = c.case_id AND cs.office_id = c.office_id WHERE c.office_id = '$OFFICE_A' AND c.case_id = '$CASE_A'")
[[ "$title_a" == "قضية المكتب أ" ]] && ok "office A contract join returns its case title" || bad "office A contract join title=$title_a"

title_legacy=$(q "SELECT cs.title FROM contracts c JOIN cases cs ON cs.id = c.case_id AND cs.office_id = c.office_id WHERE c.case_id = '$CASE_LEGACY'")
[[ "$title_legacy" == "قضية قديمة" ]] && ok "non-UUID case id remains linked" || bad "legacy case join title=$title_legacy"

cross=$(q "SELECT COUNT(*) FROM contracts c JOIN cases cs ON cs.id = c.case_id AND cs.office_id = c.office_id WHERE c.office_id = '$OFFICE_A' AND cs.office_id = '$OFFICE_B'")
[[ "$cross" == "0" ]] && ok "office A contract join does not return office B cases" || bad "cross-office contract join count=$cross"

# A text bind against contracts.case_id must succeed after the type correction.
if sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -At -c "PREPARE case_bind(text) AS SELECT COUNT(*) FROM contracts WHERE case_id = \$1; EXECUTE case_bind('$CASE_LEGACY');" | grep -qx '1'; then
  ok "text case id bind matches contracts.case_id"
else
  bad "text case id bind failed"
fi

client_name=$(q "SELECT cl.full_name FROM client_invoices i JOIN clients cl ON cl.id = i.client_id AND cl.office_id = i.office_id WHERE i.id = 'inv-a'")
[[ "$client_name" == "موكل أ" ]] && ok "invoice join returns the office client" || bad "invoice client name=$client_name"

foreign_client=$(q "SELECT COUNT(*) FROM client_invoices i JOIN clients cl ON cl.id = i.client_id WHERE i.office_id = '$OFFICE_A' AND cl.office_id = '$OFFICE_B'")
[[ "$foreign_client" == "0" ]] && ok "office A invoice join does not return office B clients" || bad "cross-office invoice join count=$foreign_client"

hearing_b=$(q "SELECT COUNT(*) FROM case_hearings WHERE office_id = '$OFFICE_B'")
[[ "$hearing_b" == "0" ]] && ok "office B has no office A hearings" || bad "office B hearing count=$hearing_b"

# Tenant role: FORCE RLS must hide the other office and reject cross-office writes.
sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adala_contract_rls') THEN
    CREATE ROLE adala_contract_rls NOINHERIT;
  END IF;
END $$;
SQL
sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "GRANT CONNECT ON DATABASE \"$DB\" TO adala_contract_rls;" >/dev/null
sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "GRANT USAGE ON SCHEMA public TO adala_contract_rls; GRANT SELECT, INSERT, UPDATE, DELETE ON cases, contracts, clients, client_invoices, case_hearings TO adala_contract_rls;" >/dev/null
rls_visible=$(sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -At <<SQL
SET ROLE adala_contract_rls;
SELECT set_config('app.current_tenant', '$OFFICE_A', false);
SELECT set_config('app.bypass_rls', 'off', false);
SELECT COUNT(*) FROM cases WHERE id = '$CASE_B';
SQL
)
# psql prints set_config rows; the count is the last line
rls_visible=$(printf '%s\n' "$rls_visible" | tail -n 1)
[[ "$rls_visible" == "0" ]] && ok "office A tenant context cannot read office B case" || bad "RLS leak count=$rls_visible"

rls_update=$(sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -At <<SQL
SET ROLE adala_contract_rls;
SELECT set_config('app.current_tenant', '$OFFICE_A', false);
SELECT set_config('app.bypass_rls', 'off', false);
WITH u AS (
  UPDATE contracts SET title = 'اختراق' WHERE office_id = '$OFFICE_B' RETURNING id
)
SELECT COUNT(*) FROM u;
SQL
)
rls_update=$(printf '%s\n' "$rls_update" | tail -n 1)
[[ "$rls_update" == "0" ]] && ok "office A tenant context cannot update office B contracts" || bad "cross-office update count=$rls_update"

rls_delete=$(sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -At <<SQL
SET ROLE adala_contract_rls;
SELECT set_config('app.current_tenant', '$OFFICE_A', false);
SELECT set_config('app.bypass_rls', 'off', false);
WITH d AS (
  DELETE FROM case_hearings WHERE office_id = '$OFFICE_B' RETURNING id
)
SELECT COUNT(*) FROM d;
SQL
)
rls_delete=$(printf '%s\n' "$rls_delete" | tail -n 1)
[[ "$rls_delete" == "0" ]] && ok "office A tenant context cannot delete office B hearings" || bad "cross-office delete count=$rls_delete"

own_update=$(sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -At <<SQL
SET ROLE adala_contract_rls;
SELECT set_config('app.current_tenant', '$OFFICE_A', false);
SELECT set_config('app.bypass_rls', 'off', false);
WITH u AS (
  UPDATE contracts SET title = 'عقد ألف محدث' WHERE case_id = '$CASE_A' AND office_id = '$OFFICE_A' RETURNING id
)
SELECT COUNT(*) FROM u;
SQL
)
own_update=$(printf '%s\n' "$own_update" | tail -n 1)
[[ "$own_update" == "1" ]] && ok "office A tenant context can update its own contract" || bad "own contract update count=$own_update"

# Forced query failure must not be indistinguishable from an empty result at SQL level.
if sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "SELECT * FROM case_hearings_missing_relation" >/tmp/contract-guard-missing.log 2>&1; then
  bad "missing relation query succeeded"
else
  grep -q 'does not exist' /tmp/contract-guard-missing.log && ok "database failure is an error, not an empty success" || bad "missing relation did not raise a database error"
fi

# Partial contracts tables created before the baseline have no case_id.
# 063 must add the TEXT column and keep existing rows.
PARTB="adala_contract_partial_$$"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$PARTB\";" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$PARTB\";" >/dev/null
sudo -u postgres psql -d "$PARTB" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
CREATE TABLE cases (
  id text PRIMARY KEY NOT NULL,
  title text NOT NULL,
  status text DEFAULT 'open' NOT NULL,
  created_at timestamp DEFAULT now() NOT NULL,
  updated_at timestamp DEFAULT now() NOT NULL
);
CREATE TABLE contracts (
  id text PRIMARY KEY NOT NULL,
  title text NOT NULL,
  status text DEFAULT 'draft' NOT NULL,
  created_at timestamp DEFAULT now() NOT NULL
);
INSERT INTO contracts (id, title) VALUES ('partial-contract-1', 'عقد جزئي');
SQL
while IFS= read -r base; do
  if ! sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$PARTB" -f "$MIG/$base" >/tmp/contract-guard-partial.log 2>&1; then
    bad "partial contracts upgrade failed at $base"
    tail -12 /tmp/contract-guard-partial.log
    break
  fi
done < <(list_required_migrations "$MIG")
partial_type=$(sudo -u postgres psql -d "$PARTB" -At -c "SELECT data_type FROM information_schema.columns WHERE table_name='contracts' AND column_name='case_id'")
partial_row=$(sudo -u postgres psql -d "$PARTB" -At -c "SELECT id||'|'||title||'|'||COALESCE(case_id,'') FROM contracts WHERE id='partial-contract-1'")
if [[ "$partial_type" == "text" && "$partial_row" == "partial-contract-1|عقد جزئي|" ]]; then
  ok "063 adds case_id TEXT on a partial contracts table and keeps the existing row"
else
  bad "partial contracts upgrade type=$partial_type row=$partial_row"
fi
sudo -u postgres psql -c "DROP DATABASE IF EXISTS \"$PARTB\";" >/dev/null

# Incompatible invoice client_id must block conversion and preserve the row.
BADB="adala_contract_bad_$$"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$BADB\";" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$BADB\";" >/dev/null
while IFS= read -r base; do
  [[ "$base" == "064_client_invoices_client_id_uuid.sql" ]] && break
  sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$BADB" -f "$MIG/$base" >/tmp/contract-guard-bad.log 2>&1 || {
    bad "pre-064 migration failed: $base"
    tail -10 /tmp/contract-guard-bad.log
    break
  }
done < <(list_required_migrations "$MIG")
sudo -u postgres psql -d "$BADB" -v ON_ERROR_STOP=1 -c "INSERT INTO client_invoices (id, invoice_number, client_id, office_id, title) VALUES ('inv-bad', 'INV-BAD', 'not-a-uuid', '$OFFICE_A', 'فاتورة سيئة');" >/dev/null
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$BADB" -f "$MIG/064_client_invoices_client_id_uuid.sql" >/tmp/contract-guard-bad.log 2>&1; then
  bad "064 converted an incompatible client_id"
else
  preserved=$(sudo -u postgres psql -d "$BADB" -At -c "SELECT client_id FROM client_invoices WHERE id='inv-bad'")
  still_text=$(sudo -u postgres psql -d "$BADB" -At -c "SELECT data_type FROM information_schema.columns WHERE table_name='client_invoices' AND column_name='client_id'")
  if [[ "$preserved" == "not-a-uuid" && "$still_text" == "text" ]]; then
    ok "064 refused incompatible client_id and preserved the row"
  else
    bad "064 block did not preserve incompatible row ($preserved, $still_text)"
  fi
fi
before_preflight=$(sudo -u postgres psql -d "$BADB" -At -c "SELECT COUNT(*)||':'||COALESCE(MAX(client_id),'') FROM client_invoices")
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$BADB" -f "$ROOT/scripts/db/preflight-064-client-id.sql" >/tmp/contract-guard-preflight.log 2>&1; then
  after_preflight=$(sudo -u postgres psql -d "$BADB" -At -c "SELECT COUNT(*)||':'||COALESCE(MAX(client_id),'') FROM client_invoices")
  if [[ "$before_preflight" == "$after_preflight" ]] && grep -q 'incompatible_pg_uuid' /tmp/contract-guard-preflight.log; then
    ok "064 preflight is read-only and reports the incompatible client_id"
  else
    bad "064 preflight changed data or omitted the incompatible count"
  fi
else
  bad "064 preflight failed on a synthetic incompatible row"
  tail -12 /tmp/contract-guard-preflight.log
fi
sudo -u postgres psql -c "DROP DATABASE IF EXISTS \"$BADB\";" >/dev/null

# PostgreSQL accepts brace-form uuid input that a hyphen regex rejects.
BRACEB="adala_contract_brace_$$"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$BRACEB\";" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$BRACEB\";" >/dev/null
while IFS= read -r base; do
  [[ "$base" == "064_client_invoices_client_id_uuid.sql" ]] && break
  sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$BRACEB" -f "$MIG/$base" >/tmp/contract-guard-brace.log 2>&1 || {
    bad "pre-064 brace migration failed: $base"
    tail -8 /tmp/contract-guard-brace.log
    break
  }
done < <(list_required_migrations "$MIG")
sudo -u postgres psql -d "$BRACEB" -v ON_ERROR_STOP=1 -c "INSERT INTO client_invoices (id, invoice_number, client_id, office_id, title) VALUES ('inv-brace', 'INV-BRACE', '{33333333-3333-4333-8333-333333333333}', '$OFFICE_A', 'فاتورة أقواس');" >/dev/null
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$BRACEB" -f "$MIG/064_client_invoices_client_id_uuid.sql" >/tmp/contract-guard-brace.log 2>&1; then
  brace_type=$(sudo -u postgres psql -d "$BRACEB" -At -c "SELECT data_type FROM information_schema.columns WHERE table_name='client_invoices' AND column_name='client_id'")
  brace_val=$(sudo -u postgres psql -d "$BRACEB" -At -c "SELECT client_id::text FROM client_invoices WHERE id='inv-brace'")
  if [[ "$brace_type" == "uuid" && "$brace_val" == "33333333-3333-4333-8333-333333333333" ]]; then
    ok "064 converts a PostgreSQL brace-form client_id and keeps the row"
  else
    bad "064 brace conversion type=$brace_type value=$brace_val"
  fi
else
  bad "064 rejected a client_id that PostgreSQL accepts as uuid"
  tail -8 /tmp/contract-guard-brace.log
fi
sudo -u postgres psql -c "DROP DATABASE IF EXISTS \"$BRACEB\";" >/dev/null

# Converted invoice client_id must join clients.id without a text cast.
if sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -At -c "SELECT COUNT(*) FROM client_invoices ci JOIN clients cl ON cl.id = ci.client_id WHERE ci.id = 'inv-a'" | grep -qx '1'; then
  ok "uuid invoice client_id joins clients.id"
else
  bad "uuid invoice client_id join failed"
fi
if sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "SELECT COUNT(*) FROM client_invoices ci JOIN clients cl ON cl.id::text = ci.client_id" >/tmp/contract-guard-textjoin.log 2>&1; then
  bad "text-to-uuid invoice join unexpectedly succeeded"
else
  grep -q 'operator does not exist' /tmp/contract-guard-textjoin.log && ok "text cast join against uuid client_id is a database error" || bad "text cast join failed without an operator error"
fi

# Restricted login role, not superuser SET ROLE.
LOGIN_ROLE="adala_contract_login_$$"
LOGIN_PASS="local-only-$$"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP ROLE IF EXISTS \"$LOGIN_ROLE\";" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE ROLE \"$LOGIN_ROLE\" LOGIN PASSWORD '$LOGIN_PASS' NOSUPERUSER NOINHERIT;" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "GRANT CONNECT ON DATABASE \"$DB\" TO \"$LOGIN_ROLE\";" >/dev/null
sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "GRANT USAGE ON SCHEMA public TO \"$LOGIN_ROLE\"; GRANT SELECT, INSERT, UPDATE, DELETE ON cases, contracts, clients, client_invoices, case_hearings TO \"$LOGIN_ROLE\";" >/dev/null
login_q() {
  PGPASSWORD="$LOGIN_PASS" psql -h 127.0.0.1 -U "$LOGIN_ROLE" -d "$DB" -v ON_ERROR_STOP=1 -At -c "$1"
}
own_cases=$(login_q "SELECT set_config('app.current_tenant', '$OFFICE_A', false); SELECT set_config('app.bypass_rls', 'off', false); SELECT COUNT(*) FROM cases WHERE id = '$CASE_A';" | tail -n 1)
foreign_cases=$(login_q "SELECT set_config('app.current_tenant', '$OFFICE_A', false); SELECT set_config('app.bypass_rls', 'off', false); SELECT COUNT(*) FROM cases WHERE id = '$CASE_B';" | tail -n 1)
missing_tenant=$(login_q "SELECT set_config('app.bypass_rls', 'off', false); SELECT COUNT(*) FROM cases;" | tail -n 1)
[[ "$own_cases" == "1" ]] && ok "restricted login reads its own office case" || bad "restricted login own case count=$own_cases"
[[ "$foreign_cases" == "0" ]] && ok "restricted login cannot read the other office case" || bad "restricted login cross-office case count=$foreign_cases"
[[ "$missing_tenant" == "0" ]] && ok "restricted login without tenant context sees no cases" || bad "missing tenant case count=$missing_tenant"
sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "DROP OWNED BY \"$LOGIN_ROLE\";" >/dev/null
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP ROLE IF EXISTS \"$LOGIN_ROLE\";" >/dev/null

# Office case links store clients.id. The portal foreign key from 038 rejects
# that id, and clients.id = client_case_links.client_id is uuid = text.
fk_present=$(q "SELECT COUNT(*) FROM pg_constraint WHERE conname = 'client_case_links_client_id_fkey'")
[[ "$fk_present" == "0" ]] && ok "067 removed the portal-only case-link foreign key" || bad "case-link foreign key still present count=$fk_present"
deleted_at_col=$(q "SELECT COUNT(*) FROM information_schema.columns WHERE table_name='clients' AND column_name='deleted_at'")
[[ "$deleted_at_col" == "1" ]] && ok "068 owns clients.deleted_at" || bad "clients.deleted_at missing after required migrations"
[[ "$(q "SELECT to_regclass('public.case_messages') IS NOT NULL")" == "t" ]] \
  && ok "069 owns case_messages" || bad "case_messages missing after required migrations"
[[ "$(q "SELECT data_type FROM information_schema.columns WHERE table_name='case_messages' AND column_name='office_id'")" == "text" ]] \
  && ok "case_messages.office_id is text" || bad "case_messages.office_id is not text"
if sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "INSERT INTO client_case_links (client_id, case_id, office_id) VALUES ('$CLIENT_A', '$CASE_A', '$OFFICE_A');" >/tmp/contract-guard-link.log 2>&1; then
  ok "office clients.id can be stored on client_case_links"
else
  bad "office client link insert failed"
  tail -8 /tmp/contract-guard-link.log
fi
linked_client=$(q "SELECT cl.id::text FROM client_case_links ccl JOIN clients cl ON cl.id::text = ccl.client_id AND cl.office_id = '$OFFICE_A' WHERE ccl.case_id = '$CASE_A' AND ccl.office_id = '$OFFICE_A'")
[[ "$linked_client" == "$CLIENT_A" ]] && ok "text join returns the office client id" || bad "office client text join=$linked_client"
if sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -c "SELECT cl.id FROM client_case_links ccl JOIN clients cl ON cl.id = ccl.client_id WHERE ccl.case_id = '$CASE_A'" >/tmp/contract-guard-uuid-text.log 2>&1; then
  bad "uuid = text case-client join unexpectedly succeeded"
else
  grep -q 'operator does not exist' /tmp/contract-guard-uuid-text.log && ok "uuid = text case-client join is a database error" || bad "uuid = text join failed without an operator error"
fi
cross_link=$(q "SELECT COUNT(*) FROM client_case_links ccl JOIN clients cl ON cl.id::text = ccl.client_id AND cl.office_id = '$OFFICE_B' WHERE ccl.case_id = '$CASE_A'")
[[ "$cross_link" == "0" ]] && ok "office B client join does not resolve the office A case link" || bad "cross-office case-client join count=$cross_link"
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/067_client_case_links_office_client_id.sql" >/tmp/contract-guard-067.log 2>&1; then
  ok "067 re-apply succeeded"
else
  bad "067 re-apply failed"
  tail -8 /tmp/contract-guard-067.log
fi
if sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/038_marketplace_client_portal_schema_authority.sql" >/tmp/contract-guard-038-replay.log 2>&1; then
  bad "038 replay accepted an office client id that is not a portal account"
else
  grep -q 'ORPHAN_FK' /tmp/contract-guard-038-replay.log && ok "038 replay fails closed while an office client link exists" || bad "038 replay failed without ORPHAN_FK"
fi
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/067_client_case_links_office_client_id.sql" >/tmp/contract-guard-067-restore.log 2>&1 \
  && ok "067 restored after the 038 replay attempt" || bad "067 restore after 038 replay failed"
[[ "$(q "SELECT client_id FROM client_case_links WHERE case_id = '$CASE_A'")" == "$CLIENT_A" ]] \
  && ok "office client link survived the 038 replay attempt" \
  || bad "office client link changed after 038 replay"

echo "  RESULTS: $PASS passed, $FAIL failed"
[[ "$FAIL" -eq 0 ]]

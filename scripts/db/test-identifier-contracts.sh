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
  065_case_hearings_schema_authority.sql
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

DB="adala_contract_guard_$$"
cleanup() {
  sudo -u postgres psql -c "DROP DATABASE IF EXISTS \"$DB\";" >/dev/null 2>&1 || true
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
SQL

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
sudo -u postgres psql -c "DROP DATABASE IF EXISTS \"$BADB\";" >/dev/null

echo "  RESULTS: $PASS passed, $FAIL failed"
[[ "$FAIL" -eq 0 ]]

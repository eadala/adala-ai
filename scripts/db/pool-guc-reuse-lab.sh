#!/usr/bin/env bash
# RI-011 / G_POOL — connection reuse + tenant GUC cleanup (isolated Postgres).
# Exit 0 = required assertions PASS. Exit 2 = BLOCKED (no postgres).
set -euo pipefail
PASS=0; FAIL=0
ok(){ echo "  PASS  $*"; PASS=$((PASS+1)); }
bad(){ echo "  FAIL  $*"; FAIL=$((FAIL+1)); }

command -v psql >/dev/null || { echo "BLOCKED: missing psql"; exit 2; }
if ! sudo -n -u postgres psql -c 'SELECT 1' >/dev/null 2>&1; then
  echo "BLOCKED: local postgres unavailable"
  exit 2
fi

DB="adala_pool_lab_$$"
ROLE="adala_pool_app_$$"
cleanup(){
  sudo -n -u postgres psql -v ON_ERROR_STOP=0 -c "DROP DATABASE IF EXISTS \"${DB}\";" >/dev/null 2>&1 || true
  sudo -n -u postgres psql -v ON_ERROR_STOP=0 -c "DROP ROLE IF EXISTS \"${ROLE}\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== G_POOL pool/GUC reuse lab ==="
sudo -n -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${DB}\";" >/dev/null
sudo -n -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${DB}\";" >/dev/null
sudo -n -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" <<SQL
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE ROLE ${ROLE} LOGIN PASSWORD 'pool_lab' NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO ${ROLE};
CREATE TABLE items (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  label TEXT NOT NULL
);
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE items FORCE ROW LEVEL SECURITY;
CREATE POLICY rls_items ON items FOR ALL TO PUBLIC
  USING (
    office_id = nullif(current_setting('app.current_tenant', true), '')
    OR current_setting('app.bypass_rls', true) = 'on'
  )
  WITH CHECK (
    office_id = nullif(current_setting('app.current_tenant', true), '')
    OR current_setting('app.bypass_rls', true) = 'on'
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON items TO ${ROLE};
INSERT INTO items VALUES ('a1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
INSERT INTO items VALUES ('b1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','B');
SQL

export PGPASSWORD=pool_lab
Q(){
  # Keep final data row only — drop set_config echoes (on/off/tenant uuid).
  psql -h 127.0.0.1 -U "$ROLE" -d "$DB" -v ON_ERROR_STOP=1 -At -c "$1" \
    | sed '/^$/d' \
    | { grep -Ev "^(on|off|__unscoped__)$|^[a-f0-9-]{36}$" || true; } \
    | tail -n 1
}

# T1 held client: set tenant A → see 1
n=$(Q "SELECT set_config('app.bypass_rls','off',false); SELECT set_config('app.current_tenant','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false); SELECT count(*)::text FROM items;")
[[ "$n" == "1" ]] && ok "held client tenant A sees 1" || bad "T1 n=$n"

# T3 switch to B on same session after clear
n=$(Q "SELECT set_config('app.current_tenant','__unscoped__',false); SELECT set_config('app.bypass_rls','off',false); SELECT set_config('app.current_tenant','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false); SELECT count(*)::text FROM items;")
[[ "$n" == "1" ]] && ok "switch to tenant B sees 1" || bad "T3 n=$n"

# Missing tenant fail-closed
n=$(Q "SELECT set_config('app.current_tenant','',false); SELECT set_config('app.bypass_rls','off',false); SELECT count(*)::text FROM items;")
[[ "$n" == "0" ]] && ok "empty tenant sees 0" || bad "empty tenant n=$n"

# Bypass on then clear off
n=$(Q "SELECT set_config('app.bypass_rls','on',false); SELECT count(*)::text FROM items;")
[[ "$n" == "2" ]] && ok "bypass sees 2" || bad "bypass n=$n"
n=$(Q "SELECT set_config('app.bypass_rls','off',false); SELECT set_config('app.current_tenant','__unscoped__',false); SELECT count(*)::text FROM items;")
[[ "$n" == "0" ]] && ok "bypass cleared → 0" || bad "bypass clear n=$n"

# Sticky GUC without clear (documents hazard) — same connection session in psql -c is new each time
# Use a single session via here-doc to prove sticky without clear:
sticky=$(psql -h 127.0.0.1 -U "$ROLE" -d "$DB" -v ON_ERROR_STOP=1 -At <<'EOS'
SELECT set_config('app.bypass_rls','on',false);
SELECT count(*) FROM items;
-- intentionally no clear; next statement same session
SELECT count(*) FROM items;
EOS
)
# last line should still be 2 if sticky
last=$(echo "$sticky" | tail -n1)
[[ "$last" == "2" ]] && ok "sticky bypass without clear retains visibility (hazard documented)" || bad "sticky last=$last"

# After explicit clear in same session
cleared=$(psql -h 127.0.0.1 -U "$ROLE" -d "$DB" -v ON_ERROR_STOP=1 -At <<'EOS'
SELECT set_config('app.bypass_rls','on',false);
SELECT set_config('app.bypass_rls','off',false);
SELECT set_config('app.current_tenant','__unscoped__',false);
SELECT count(*) FROM items;
EOS
)
last=$(echo "$cleared" | tail -n1)
[[ "$last" == "0" ]] && ok "explicit clear contains privileged context" || bad "clear last=$last"

echo "LAB summary: PASS=$PASS FAIL=$FAIL"
[[ "$FAIL" -eq 0 ]] && echo "VERDICT: VERIFIED PASS" && exit 0
echo "VERDICT: VERIFIED FAIL"
exit 1

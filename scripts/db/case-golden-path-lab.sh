#!/usr/bin/env bash
# ADALA-ENGINEERING-LAB-004 — Case management golden-path + dual-tenant isolation.
# LOCAL disposable PostgreSQL only. Never touches production.
# Exit 0 = all required assertions passed.
# Exit 2 = BLOCKED (postgres unavailable).
set -euo pipefail

PASS=0; FAIL=0
ok(){ echo "  PASS  $*"; PASS=$((PASS+1)); }
bad(){ echo "  FAIL  $*"; FAIL=$((FAIL+1)); }
require_cmd(){ command -v "$1" >/dev/null || { echo "BLOCKED: missing $1"; exit 2; }; }

require_cmd psql
require_cmd sudo

if ! sudo -n -u postgres psql -c 'SELECT 1' >/dev/null 2>&1; then
  echo "BLOCKED: local postgres not reachable as role postgres"
  exit 2
fi

TEST_DB="adala_case_lab_$$"
APP_ROLE="adala_case_app_$$"
OFFICE_A="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
OFFICE_B="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
LAWYER_A="lawyer-a-1"
CLIENT_A="client-a-1"
CASE_A="case-a-1"

cleanup(){
  sudo -n -u postgres psql -v ON_ERROR_STOP=0 -c "DROP DATABASE IF EXISTS \"${TEST_DB}\";" >/dev/null 2>&1 || true
  sudo -n -u postgres psql -v ON_ERROR_STOP=0 -c "DROP ROLE IF EXISTS \"${APP_ROLE}\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== LAB-004 case golden-path ==="
echo "TEST_DB=$TEST_DB"

sudo -n -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${TEST_DB}\";" >/dev/null
sudo -n -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${TEST_DB}\";" >/dev/null
sudo -n -u postgres psql -v ON_ERROR_STOP=1 -d "$TEST_DB" <<SQL
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE ROLE ${APP_ROLE} LOGIN PASSWORD 'case_lab_app' NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO ${APP_ROLE};

CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  case_type TEXT NOT NULL DEFAULT 'civil',
  status TEXT NOT NULL DEFAULT 'open',
  client_id TEXT REFERENCES clients(id),
  client_name TEXT,
  assigned_to TEXT,
  created_by TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE case_hearings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT NOT NULL REFERENCES cases(id),
  office_id TEXT NOT NULL,
  hearing_date TIMESTAMPTZ NOT NULL,
  court_room TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  notes TEXT
);

CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'medium',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT NOT NULL REFERENCES cases(id),
  office_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT,
  file_size INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT REFERENCES cases(id),
  office_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE revenues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  title TEXT NOT NULL,
  category TEXT,
  amount NUMERIC NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO \$\$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients','cases','case_hearings','tasks','documents','contracts','revenues'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY rls_%I ON %I FOR ALL TO PUBLIC USING (
         office_id = nullif(current_setting(''app.current_tenant'', true), '''')
         OR current_setting(''app.bypass_rls'', true) = ''on''
       ) WITH CHECK (
         office_id = nullif(current_setting(''app.current_tenant'', true), '''')
         OR current_setting(''app.bypass_rls'', true) = ''on''
       )', t, t);
  END LOOP;
END\$\$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_ROLE};
SQL

q() {
  local sql="$1"
  # Drop set_config echo lines (on/off/tenant uuid) and command tags; keep data.
  # Never let grep exit 1 under pipefail when a seed INSERT returns only tags.
  PGPASSWORD=case_lab_app psql -h 127.0.0.1 -U "$APP_ROLE" -d "$TEST_DB" -v ON_ERROR_STOP=1 -At -c "$sql" \
    | sed '/^$/d' \
    | { grep -Ev "^(on|off|INSERT|UPDATE|DELETE|SELECT)( |$)|^${OFFICE_A}$|^${OFFICE_B}$" || true; } \
    | tail -n 1
}

as_a(){ echo "SELECT set_config('app.bypass_rls','off',true); SELECT set_config('app.current_tenant','${OFFICE_A}',true); $1"; }
as_b(){ echo "SELECT set_config('app.bypass_rls','off',true); SELECT set_config('app.current_tenant','${OFFICE_B}',true); $1"; }
as_none(){ echo "SELECT set_config('app.bypass_rls','off',true); SELECT set_config('app.current_tenant','',true); $1"; }

echo "--- G1 create client (tenant A) ---"
n=$(q "$(as_a "INSERT INTO clients(id,office_id,full_name,phone) VALUES('${CLIENT_A}','${OFFICE_A}','عميل أ','0500000001') RETURNING id;")")
[[ "$n" == "$CLIENT_A" ]] && ok "client created under A" || bad "client create n=$n"

echo "--- G2 create case linked to client ---"
n=$(q "$(as_a "INSERT INTO cases(id,office_id,title,case_type,status,client_id,client_name,assigned_to,created_by)
  VALUES('${CASE_A}','${OFFICE_A}','قضية تجريبية','civil','open','${CLIENT_A}','عميل أ','${LAWYER_A}','${LAWYER_A}')
  RETURNING id;")")
[[ "$n" == "$CASE_A" ]] && ok "case created under A" || bad "case create n=$n"

echo "--- G3 update case status transition ---"
n=$(q "$(as_a "UPDATE cases SET status='in_progress', updated_at=NOW()
  WHERE id='${CASE_A}' AND office_id='${OFFICE_A}' AND deleted_at IS NULL
  RETURNING status;")")
[[ "$n" == "in_progress" ]] && ok "status → in_progress" || bad "status update n=$n"

echo "--- G4 hearing + task + document + contract + revenue ---"
hid=$(q "$(as_a "INSERT INTO case_hearings(case_id,office_id,hearing_date,court_room,status)
  VALUES('${CASE_A}','${OFFICE_A}', NOW() + interval '7 days','قاعة 1','scheduled') RETURNING id;")")
[[ -n "$hid" && "$hid" != "" ]] && ok "hearing linked" || bad "hearing missing"

tid=$(q "$(as_a "INSERT INTO tasks(office_id,case_id,title,status,priority)
  VALUES('${OFFICE_A}','${CASE_A}','إعداد مذكرة','todo','high') RETURNING id;")")
[[ -n "$tid" ]] && ok "task linked" || bad "task missing"

did=$(q "$(as_a "INSERT INTO documents(case_id,office_id,file_name,file_type,file_size)
  VALUES('${CASE_A}','${OFFICE_A}','memo.pdf','application/pdf',1024) RETURNING id;")")
[[ -n "$did" ]] && ok "document linked" || bad "document missing"

cid=$(q "$(as_a "INSERT INTO contracts(case_id,office_id,title,status)
  VALUES('${CASE_A}','${OFFICE_A}','عقد أتعاب','active') RETURNING id;")")
[[ -n "$cid" ]] && ok "contract linked" || bad "contract missing"

rid=$(q "$(as_a "INSERT INTO revenues(office_id,case_id,title,category,amount)
  VALUES('${OFFICE_A}','${CASE_A}','دفعة مقدمة','retainer',5000) RETURNING id;")")
[[ -n "$rid" ]] && ok "revenue linked with office_id" || bad "revenue missing"

echo "--- G5 referential coherence (same tenant) ---"
n=$(q "$(as_a "SELECT count(*)::text FROM cases c
  JOIN clients cl ON cl.id=c.client_id AND cl.office_id=c.office_id
  JOIN case_hearings h ON h.case_id=c.id AND h.office_id=c.office_id
  JOIN tasks t ON t.case_id=c.id AND t.office_id=c.office_id
  JOIN documents d ON d.case_id=c.id AND d.office_id=c.office_id
  JOIN contracts ct ON ct.case_id=c.id AND ct.office_id=c.office_id
  JOIN revenues r ON r.case_id=c.id AND r.office_id=c.office_id
  WHERE c.id='${CASE_A}';")")
[[ "$n" == "1" ]] && ok "full join coherence for case A" || bad "coherence join n=$n"

echo "--- N1 missing tenant context fails closed ---"
n=$(q "$(as_none "SELECT count(*)::text FROM cases;")")
[[ "$n" == "0" ]] && ok "empty tenant sees 0 cases" || bad "empty tenant leak n=$n"

echo "--- N2 seed tenant B noise ---"
q "$(as_b "INSERT INTO clients(id,office_id,full_name) VALUES('client-b-1','${OFFICE_B}','عميل ب');")" >/dev/null
q "$(as_b "INSERT INTO cases(id,office_id,title,client_name,assigned_to)
  VALUES('case-b-1','${OFFICE_B}','قضية ب','عميل ب','lawyer-b');")" >/dev/null
ok "tenant B seeded"

echo "--- N3 cross-tenant read denied ---"
n=$(q "$(as_a "SELECT count(*)::text FROM cases WHERE office_id='${OFFICE_B}';")")
[[ "$n" == "0" ]] && ok "A cannot read B cases" || bad "cross-tenant read n=$n"

n=$(q "$(as_a "SELECT count(*)::text FROM documents WHERE office_id='${OFFICE_B}';")")
[[ "$n" == "0" ]] && ok "A cannot read B documents" || bad "cross-tenant docs n=$n"

echo "--- N4 cross-tenant write denied ---"
if PGPASSWORD=case_lab_app psql -h 127.0.0.1 -U "$APP_ROLE" -d "$TEST_DB" -v ON_ERROR_STOP=1 -At -c \
  "$(as_a "INSERT INTO cases(id,office_id,title) VALUES('case-x','${OFFICE_B}','leak');")" \
  >/tmp/case_lab_write_err 2>&1; then
  bad "cross-tenant insert unexpectedly succeeded"
else
  ok "cross-tenant insert rejected"
fi

echo "--- N5 connection reuse does not retain prior tenant ---"
n=$(q "SELECT set_config('app.bypass_rls','off',true);
       SELECT set_config('app.current_tenant','${OFFICE_A}',true);
       SELECT set_config('app.current_tenant','${OFFICE_B}',true);
       SELECT count(*)::text FROM cases WHERE office_id='${OFFICE_A}';")
[[ "$n" == "0" ]] && ok "tenant switch clears A visibility" || bad "stale tenant context n=$n"

echo "--- G6 soft-close case ---"
n=$(q "$(as_a "UPDATE cases SET status='closed', updated_at=NOW()
  WHERE id='${CASE_A}' AND office_id='${OFFICE_A}' RETURNING status;")")
[[ "$n" == "closed" ]] && ok "case closed" || bad "close n=$n"

echo
echo "LAB-004 summary: PASS=$PASS FAIL=$FAIL"
if [[ "$FAIL" -gt 0 ]]; then
  echo "VERDICT: VERIFIED FAIL"
  exit 1
fi
echo "VERDICT: VERIFIED PASS (persistence + RLS lab; HTTP/auth layers still NOT VERIFIED here)"
exit 0

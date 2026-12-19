#!/usr/bin/env bash
# Focused regression: a required migration cannot silently escape qualification.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/db/required-migrations.sh
source "$ROOT/scripts/db/required-migrations.sh"

MIG_DIR="$ROOT/artifacts/api-server/migrations"
PASS=0
FAIL=0

ok() { echo "  ✅ $*"; PASS=$((PASS + 1)); }
bad() { echo "  ❌ $*"; FAIL=$((FAIL + 1)); }

echo "══ Migration coverage regression"

latest="$(assert_required_migration_coverage "$MIG_DIR")" && ok "every numbered migration is in the qualification order (latest $latest)" || bad "qualification order omitted a required migration"

listed="$(list_required_migrations "$MIG_DIR")"
for must in \
  023_trial_uuid_offices.sql \
  024_tasks_tenant_ownership.sql \
  056_rls_runtime_schema_authority.sql \
  057_monitoring_isolation_rls_schema_authority.sql \
  058_invitations_office_id_schema_authority.sql \
  059_rls_fail_closed_empty_tenant.sql \
  060_vault_rls_fail_closed.sql \
  061_legal_financial_product_completion.sql
do
  if grep -Fxq "$must" <<<"$listed"; then
    ok "required migration listed: $must"
  else
    bad "required migration missing from qualification order: $must"
  fi
done

latest_num="${latest%%_*}"
if [[ "$latest_num" =~ ^[0-9]+$ ]] && ((10#$latest_num >= 61)); then
  ok "latest required migration is at least 061 ($latest)"
else
  bad "latest required migration stopped before 061 ($latest)"
fi

# Negative proof: an applied set that stops at the old ceiling must fail.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
printf '%s\n' "$listed" >"$tmp/required.txt"
grep -v -E '^(023_|024_|058_|059_|060_|061_)' "$tmp/required.txt" >"$tmp/applied-ceiling.txt" || true
if assert_applied_covers_required "$tmp/required.txt" "$tmp/applied-ceiling.txt" >/dev/null 2>"$tmp/ceiling.err"; then
  bad "applied set stopping at the old ceiling was accepted"
else
  grep -q 'required migration was not applied:' "$tmp/ceiling.err" && ok "missing required migration fails qualification" || bad "ceiling failure did not name the omitted migration"
fi

# A newly added required file must enter the qualification order.
probe_dir="$tmp/migrations"
mkdir -p "$probe_dir"
cp "$MIG_DIR"/*.sql "$probe_dir/"
printf '%s\n' '-- coverage probe' >"$probe_dir/099_coverage_probe.sql"
probe_list="$(list_required_migrations "$probe_dir")"
if grep -Fxq '099_coverage_probe.sql' <<<"$probe_list"; then
  ok "new required migration is discovered"
else
  bad "new required migration escaped discovery"
fi
probe_latest="$(assert_required_migration_coverage "$probe_dir")"
[[ "$probe_latest" == "099_coverage_probe.sql" ]] && ok "latest discovered migration is the new required file" || bad "latest discovered migration was $probe_latest"

# Harness must apply the discovered order, including the former ceiling gap.
harness="$ROOT/scripts/db/test-migrations.integration.sh"
if grep -q 'list_required_migrations' "$harness" && grep -q 'apply_required_migrations' "$harness"; then
  ok "harness applies the discovered required migration order"
else
  bad "harness does not apply the discovered required migration order"
fi
if grep -n 'apply_all_migrations()' -A 20 "$harness" | grep -q 'apply_migration_057'; then
  bad "apply_all_migrations still hard-stops at 057"
else
  ok "apply_all_migrations has no hardcoded 057 ceiling"
fi

echo "  RESULTS: $PASS passed, $FAIL failed"
[[ "$FAIL" -eq 0 ]]

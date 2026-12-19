#!/usr/bin/env bash
# Authoritative migration discovery and apply order for qualification.
# Historical prefix is not filename order: 003 runs before 001.
# Every other numbered SQL file in the migrations directory is required and
# is appended in numeric order so a new migration cannot sit outside the list.

required_migration_historical_prefix() {
  cat <<'EOF'
003_drizzle_baseline_safe.sql
001_tenant_isolation.sql
004_legal_core_extensions.sql
005_tenant_platform_tables.sql
006_post_migration_api_support.sql
007_office_storage_quota_text_tenant.sql
008_storage_files_text_tenant.sql
009_storage_folders.sql
010_office_ledger_performance_indexes.sql
011_stripe_infrastructure_tables.sql
012_payment_transactions.sql
013_erp_schema.sql
014_bankruptcy_schema.sql
015_tasks_branches_schema.sql
016_office_messages_fts.sql
017_cases_schema.sql
018_money_numeric_batch1.sql
019_money_numeric_batch2.sql
020_performance_hotpath_indexes.sql
021_rag_schema_foundation.sql
023_trial_uuid_offices.sql
024_tasks_tenant_ownership.sql
025_billing_schema_authority.sql
026_promo_schema_authority.sql
027_event_daily_counts_schema_authority.sql
028_case_autopilot_reports_schema_authority.sql
029_office_messages_fts_readiness.sql
030_office_messages_case_id_text.sql
031_message_conversations_schema_authority.sql
032_gateway_settings_schema_authority.sql
033_document_v2_schema_authority.sql
034_jlwm_core_schema_authority.sql
035_jlwm_satellites_schema_authority.sql
036_jlwm_reliability_schema_authority.sql
037_financial_remaining_schema_authority.sql
038_marketplace_client_portal_schema_authority.sql
039_ai_credits_usage_schema_authority.sql
040_ai_provider_engine_schema_authority.sql
041_ai_events_schema_authority.sql
042_ai_agents_schema_authority.sql
043_case_ai_insights_schema_authority.sql
044_ai_coo_notif_settings_schema_authority.sql
045_support_ai_schema_authority.sql
046_support_enterprise_schema_authority.sql
047_calendar_schema_authority.sql
048_hr_internal_schema_authority.sql
049_hr_performance_schema_authority.sql
050_hr_enterprise_schema_authority.sql
051_office_notification_settings_schema_authority.sql
052_messaging_runtime_indexes_schema_authority.sql
053_security_centers_schema_authority.sql
054_platform_runtime_schema_authority.sql
055_platform_runtime_b2_schema_authority.sql
056_rls_runtime_schema_authority.sql
057_monitoring_isolation_rls_schema_authority.sql
EOF
}

list_required_migrations() {
  local dir="${1:?migrations directory required}"
  local name
  declare -A seen=()
  local extras=()

  if [[ ! -d "$dir" ]]; then
    echo "migrations directory missing: $dir" >&2
    return 1
  fi

  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    if [[ ! -f "$dir/$name" ]]; then
      echo "required migration missing: $name" >&2
      return 1
    fi
    printf '%s\n' "$name"
    seen["$name"]=1
  done < <(required_migration_historical_prefix)

  local f
  shopt -s nullglob
  for f in "$dir"/*.sql; do
    name="$(basename "$f")"
    [[ "$name" =~ ^[0-9]+_.*\.sql$ ]] || continue
    [[ -n "${seen[$name]:-}" ]] && continue
    extras+=("$name")
  done
  shopt -u nullglob

  if ((${#extras[@]} > 0)); then
    printf '%s\n' "${extras[@]}" | sort -t_ -k1,1n -k2,2
  fi
}

assert_required_migration_coverage() {
  local dir="${1:?migrations directory required}"
  local listed name f
  listed="$(list_required_migrations "$dir")" || return 1

  shopt -s nullglob
  for f in "$dir"/*.sql; do
    name="$(basename "$f")"
    [[ "$name" =~ ^[0-9]+_.*\.sql$ ]] || continue
    if ! grep -Fxq "$name" <<<"$listed"; then
      echo "required migration omitted from qualification order: $name" >&2
      return 1
    fi
  done
  shopt -u nullglob

  local latest
  latest="$(printf '%s\n' "$listed" | tail -n 1)"
  if [[ -z "$latest" ]]; then
    echo "required migration list is empty" >&2
    return 1
  fi
  printf '%s\n' "$latest"
}

assert_applied_covers_required() {
  local required_file="${1:?}"
  local applied_file="${2:?}"
  local name
  local missing=0
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    if ! grep -Fxq "$name" "$applied_file"; then
      echo "required migration was not applied: $name" >&2
      missing=1
    fi
  done < "$required_file"
  [[ "$missing" -eq 0 ]]
}

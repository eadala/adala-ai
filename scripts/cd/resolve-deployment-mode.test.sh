#!/usr/bin/env bash
# Contract checks for adaptive deployment modes. No network.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RESOLVE="$ROOT/scripts/cd/resolve-deployment-mode.sh"
PASS=0
FAIL=0

expect() {
  local label="$1" key="$2" want="$3"
  shift 3
  local got
  got="$(env -u ADALA_DEPLOYMENT_MODE -u ADALA_CD_KILL_SWITCH -u ADALA_STAGING_CD_ACTIVE -u ADALA_CD_ACTIVE "$@" bash "$RESOLVE" | awk -F= -v k="$key" '$1==k {print $2}')"
  if [[ "$got" == "$want" ]]; then
    echo "  ok $label"
    PASS=$((PASS+1))
  else
    echo "  fail $label expected $key=$want got ${got:-empty}"
    FAIL=$((FAIL+1))
  fi
}

echo "=== resolve-deployment-mode ==="

expect "unset vars derive maintenance" DEPLOYMENT_MODE MAINTENANCE
expect "unset vars staging off" STAGING_AUTO false
expect "staging only derives commercial" DEPLOYMENT_MODE COMMERCIAL ADALA_STAGING_CD_ACTIVE=true
expect "staging only production off" PRODUCTION_AUTO false ADALA_STAGING_CD_ACTIVE=true
expect "both vars derive development" DEPLOYMENT_MODE DEVELOPMENT ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true
expect "production var alone derives development" DEPLOYMENT_MODE DEVELOPMENT ADALA_CD_ACTIVE=true
expect "both vars production on" PRODUCTION_AUTO true ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true

expect "explicit development keeps staging" STAGING_AUTO true ADALA_DEPLOYMENT_MODE=DEVELOPMENT ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true
expect "explicit development keeps production" PRODUCTION_AUTO true ADALA_DEPLOYMENT_MODE=DEVELOPMENT ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true
expect "development still needs production activation" PRODUCTION_AUTO false ADALA_DEPLOYMENT_MODE=DEVELOPMENT ADALA_STAGING_CD_ACTIVE=true

expect "commercial keeps staging" STAGING_AUTO true ADALA_DEPLOYMENT_MODE=COMMERCIAL ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true
expect "commercial disables production auto" PRODUCTION_AUTO false ADALA_DEPLOYMENT_MODE=COMMERCIAL ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true

expect "maintenance disables staging" STAGING_AUTO false ADALA_DEPLOYMENT_MODE=MAINTENANCE ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true
expect "maintenance disables production" PRODUCTION_AUTO false ADALA_DEPLOYMENT_MODE=MAINTENANCE ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true

expect "kill switch overrides development" DEPLOYMENT_MODE MAINTENANCE ADALA_DEPLOYMENT_MODE=DEVELOPMENT ADALA_CD_KILL_SWITCH=true ADALA_STAGING_CD_ACTIVE=true ADALA_CD_ACTIVE=true
expect "kill switch stops staging" STAGING_AUTO false ADALA_DEPLOYMENT_MODE=DEVELOPMENT ADALA_CD_KILL_SWITCH=1 ADALA_STAGING_CD_ACTIVE=true
expect "invalid mode fails closed" DEPLOYMENT_REASON invalid_deployment_mode ADALA_DEPLOYMENT_MODE=SHIP

echo "RESULT_PASS=$PASS RESULT_FAIL=$FAIL"
[[ "$FAIL" -eq 0 ]]

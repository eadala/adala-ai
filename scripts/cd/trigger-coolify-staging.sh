#!/usr/bin/env bash
# Staging-only Coolify deploy trigger. Never prints secrets.
# Distinct from production trigger-coolify.sh (deploy/production path).
# Requires: COOLIFY_STAGING_DEPLOY_WEBHOOK_URL, ADALA_STAGING_CD_ACTIVE=true
# Honors ADALA_CD_KILL_SWITCH. Does not require production credential-incident flag.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

if [[ "${ADALA_CD_KILL_SWITCH:-}" == "1" || "${ADALA_CD_KILL_SWITCH:-}" == "true" ]]; then
  echo "RESULT=BLOCKED reason=kill_switch"
  exit 2
fi
eval "$(bash "$ROOT/scripts/cd/resolve-deployment-mode.sh")"
echo "deployment_mode=${DEPLOYMENT_MODE} staging_auto=${STAGING_AUTO} reason=${DEPLOYMENT_REASON}"
if [[ "${DEPLOYMENT_MODE_SOURCE}" == "invalid" || ( "${DEPLOYMENT_MODE}" == "MAINTENANCE" && "${DEPLOYMENT_MODE_SOURCE}" != "derived" ) ]]; then
  echo "RESULT=BLOCKED reason=${DEPLOYMENT_REASON}"
  exit 2
fi
if [[ "${CD_SIMULATION:-}" == "1" ]]; then
  echo "RESULT=SIMULATED_STAGING_DEPLOY commit=$(git rev-parse HEAD 2>/dev/null || echo unknown)"
  echo "NOTE: no Coolify webhook called"
  exit 0
fi
if [[ "${ADALA_STAGING_CD_ACTIVE:-}" != "true" && "${ADALA_STAGING_CD_ACTIVE:-}" != "1" ]]; then
  echo "RESULT=BLOCKED reason=staging_cd_not_activated"
  exit 2
fi

URL="${COOLIFY_STAGING_DEPLOY_WEBHOOK_URL:-}"
if [[ -z "$URL" ]]; then
  echo "RESULT=BLOCKED reason=missing_COOLIFY_STAGING_DEPLOY_WEBHOOK_URL"
  exit 2
fi

SAFE_URL="$(echo "$URL" | sed -E 's#://([^:@/]+):([^@/]+)@#://***:***@#; s/([?&](token|key|secret)=)[^&]*/\1***/gi')"
echo "TRIGGERING Coolify STAGING webhook (redacted)=$SAFE_URL"
echo "expected_commit=$(git rev-parse HEAD 2>/dev/null || echo unknown)"
code=$(curl -sS -o /tmp/coolify-staging-deploy.out -w "%{http_code}" -X POST "$URL" --max-time 60 || echo 000)
echo "http_status=$code"
if [[ "$code" != "200" && "$code" != "201" && "$code" != "204" ]]; then
  echo "RESULT=VERIFIED_FAIL"
  exit 1
fi
echo "RESULT=VERIFIED_PASS"
exit 0

#!/usr/bin/env bash
# CD-013 — application-image rollback via previous registry entry + Coolify webhook.
# Never reverses migrations. Never touches PostgreSQL data.
# Requires ROLLBACK_CONFIRM=YES for live trigger.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

echo "=== rollback-production (application image only) ==="
echo "policy: never_auto_reverse_migrations=true; never_touch_postgres_data=true"

if [[ "${ADALA_CD_KILL_SWITCH:-}" == "1" || "${ADALA_CD_KILL_SWITCH:-}" == "true" ]]; then
  echo "RESULT=BLOCKED reason=kill_switch"
  exit 2
fi

PREV_JSON="$(node scripts/cd/release-registry.mjs previous 2>/dev/null || true)"
PREV_COMMIT="$(python3 -c 'import json,sys; d=json.loads(sys.argv[1] or "{}"); print((d.get("previous") or {}).get("commit") or "")' "$PREV_JSON")"
PREV_DIGEST="$(python3 -c 'import json,sys; d=json.loads(sys.argv[1] or "{}"); print((d.get("previous") or {}).get("digest") or "")' "$PREV_JSON")"

if [[ -z "$PREV_COMMIT" ]]; then
  echo "RESULT=BLOCKED reason=no_previous_release_in_registry"
  exit 2
fi

echo "previous_commit=$PREV_COMMIT previous_digest=$PREV_DIGEST"

if [[ "${ROLLBACK_CONFIRM:-}" != "YES" ]]; then
  echo "DRY_RUN: would reset deploy/production to $PREV_COMMIT and trigger Coolify webhook"
  echo "RESULT=BLOCKED reason=ROLLBACK_CONFIRM_not_YES"
  exit 2
fi

# Open circuit breaker before mutating production tip
node scripts/cd/circuit-breaker.mjs open --reason production_rollback_in_progress --by rollback || true

# Re-point deploy/production at previous successful commit (must already exist as object)
if ! git cat-file -e "${PREV_COMMIT}^{commit}" 2>/dev/null; then
  echo "RESULT=BLOCKED reason=previous_commit_object_missing"
  exit 2
fi

git update-ref refs/heads/deploy/production "$PREV_COMMIT"
if [[ "${ALLOW_PUBLIC_CLEAN_DEPLOY_PUSH:-0}" == "1" ]]; then
  git push -u origin "refs/heads/deploy/production:refs/heads/deploy/production" --force-with-lease || \
    git push -u origin "refs/heads/deploy/production:refs/heads/deploy/production"
else
  echo "RESULT=BLOCKED reason=ALLOW_PUBLIC_CLEAN_DEPLOY_PUSH_not_1"
  exit 2
fi

export ADALA_CD_ACTIVE="${ADALA_CD_ACTIVE:-true}"
export ADALA_CREDENTIAL_INCIDENT_CLEARED="${ADALA_CREDENTIAL_INCIDENT_CLEARED:-true}"
# Intentional recovery may trigger while breaker is open
export CD_CIRCUIT_BREAKER_OVERRIDE=1
bash scripts/cd/trigger-coolify.sh

if [[ -n "${PRODUCTION_BASE_URL:-}${APP_BASE_URL:-}" ]]; then
  export APP_BASE_URL="${APP_BASE_URL:-$PRODUCTION_BASE_URL}"
  export EXPECT_COMMIT="$PREV_COMMIT"
  bash scripts/cd/post-deploy-verify.sh
fi

node scripts/cd/release-registry.mjs record \
  --commit "$PREV_COMMIT" \
  --digest "rollback:${PREV_DIGEST:-$PREV_COMMIT}" \
  --status success \
  --note "cd-013-application-rollback"

echo "RESULT=ROLLBACK_TRIGGERED commit=$PREV_COMMIT"
echo "NOTE: leave circuit breaker OPEN until ops confirms stability, then: node scripts/cd/circuit-breaker.mjs close --by ops"
exit 0

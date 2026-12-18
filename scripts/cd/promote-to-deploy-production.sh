#!/usr/bin/env bash
# CD-013 / CD-001 — protected promote of an eligible develop tip onto deploy/production.
# Fail-closed. Soft-skips (exit 0) when not eligible so develop CI stays green.
# Never pushes main.
# Coolify trigger runs in the SAME CI job after push: GITHUB_TOKEN pushes do not
# start downstream workflows on deploy/production.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

SRC_REF="${1:-HEAD}"
SOFT="${PRODUCTION_PROMOTE_SOFT:-1}"

echo "=== promote-to-deploy-production src=$SRC_REF soft=$SOFT ==="

ELIG_ARGS=()
if [[ "$SOFT" == "1" || "$SOFT" == "true" ]]; then
  ELIG_ARGS+=(--soft)
fi

node scripts/cd/assert-production-eligibility.mjs "${ELIG_ARGS[@]}" | tee /tmp/prod-elig.json
eligible="$(python3 -c 'import json;print(json.load(open("/tmp/prod-elig.json"))["eligible"])')"

if [[ "$eligible" != "True" && "$eligible" != "true" ]]; then
  echo "RESULT=SKIPPED reason=not_eligible"
  echo "NOTE: production remain fail-closed; no deploy/production push"
  exit 0
fi

# Contaminated ancestry hard stop on source tip
CONTAM=3f1a3e36c8b6ace9e1bf1b6c072951f8a8f6f925
if git rev-list --objects "$SRC_REF" | grep -q "$CONTAM"; then
  echo "RESULT=BLOCKED reason=contaminated_history_on_source"
  node scripts/cd/circuit-breaker.mjs open --reason contaminated_history_on_source --by promote || true
  exit 1
fi

# Prepare orphan clean deploy branch locally (no push yet)
ALLOW_PUBLIC_CLEAN_DEPLOY_PUSH=0 bash scripts/cd/prepare-clean-deploy-branch.sh "$SRC_REF"

CLEAN="$(git rev-parse refs/heads/deploy/production)"
SRC="$(git rev-parse "$SRC_REF")"
TREE="$(git rev-parse "${SRC_REF}^{tree}")"
echo "PROMOTE_SRC=$SRC"
echo "PROMOTE_TREE=$TREE"
echo "PROMOTE_CLEAN=$CLEAN"

if [[ "${ALLOW_PUBLIC_CLEAN_DEPLOY_PUSH:-0}" != "1" ]]; then
  echo "RESULT=PREPARED_NO_PUSH reason=ALLOW_PUBLIC_CLEAN_DEPLOY_PUSH_not_1"
  echo "NOTE: CI sets ALLOW_PUBLIC_CLEAN_DEPLOY_PUSH=1 only after eligibility"
  exit 0
fi

if [[ "${ADALA_CREDENTIAL_INCIDENT_CLEARED:-}" != "true" && "${ADALA_CREDENTIAL_INCIDENT_CLEARED:-}" != "1" ]]; then
  echo "RESULT=BLOCKED reason=credential_incident_not_cleared"
  exit 1
fi

echo "PUSHING orphan deploy/production=$CLEAN"
git push -u origin "refs/heads/deploy/production:refs/heads/deploy/production" --force-with-lease || \
  git push -u origin "refs/heads/deploy/production:refs/heads/deploy/production"

node scripts/cd/release-registry.mjs record \
  --commit "$CLEAN" \
  --digest "promote:${CLEAN}" \
  --status success \
  --note "cd-013-promote-from-${SRC:0:12}"

echo "RESULT=PROMOTED clean=$CLEAN src=$SRC"
exit 0

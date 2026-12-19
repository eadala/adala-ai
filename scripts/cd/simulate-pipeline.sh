#!/usr/bin/env bash
# Isolated end-to-end CD simulation — never calls Coolify; never activates prod.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
PASS=0; FAIL=0
ok(){ echo "  ✅ $*"; PASS=$((PASS+1)); }
bad(){ echo "  ❌ $*"; FAIL=$((FAIL+1)); }

echo "=== cd-simulate-pipeline ==="

export CD_SIMULATION=1
export ADALA_CD_KILL_SWITCH=0
export ADALA_CREDENTIAL_INCIDENT_CLEARED=false
export ADALA_CD_ACTIVE=false

echo "--- S1 preflight blocks when credential uncleared ---"
if ./scripts/cd/preflight.sh HEAD >/tmp/cd-s1.json 2>&1; then
  bad "preflight unexpectedly passed"
else
  grep -q credential_incident_not_cleared /tmp/cd-s1.json && ok "preflight blocks uncleared credential" || bad "missing credential blocker"
fi

echo "--- S2 kill switch blocks ---"
if ADALA_CD_KILL_SWITCH=1 ADALA_CREDENTIAL_INCIDENT_CLEARED=true ./scripts/cd/preflight.sh HEAD >/tmp/cd-s2.json 2>&1; then
  bad "kill switch did not block"
else
  grep -q kill_switch_active /tmp/cd-s2.json && ok "kill switch blocks" || bad "kill switch missing"
fi

echo "--- S3 contaminated history contract ---"
CONTAM=3f1a3e36c8b6ace9e1bf1b6c072951f8a8f6f925
if git rev-list --objects HEAD | grep -q "$CONTAM"; then
  if ADALA_CREDENTIAL_INCIDENT_CLEARED=true ADALA_CD_KILL_SWITCH=0 ADALA_DB_BACKUP_VERIFIED=true \
    ./scripts/cd/preflight.sh HEAD >/tmp/cd-s3.json 2>&1; then
    bad "contaminated history unexpectedly allowed"
  else
    grep -q contaminated_history_reachable /tmp/cd-s3.json && ok "contaminated history blocks" || bad "contam blocker missing"
  fi
else
  ok "contaminated blob absent from tip object set (clean for promote orphan path)"
fi

echo "--- S4 trigger blocked when CD inactive (no simulation) ---"
if env -u CD_SIMULATION ADALA_CREDENTIAL_INCIDENT_CLEARED=true ADALA_CD_ACTIVE=false ADALA_CD_KILL_SWITCH=0 \
  ./scripts/cd/trigger-coolify.sh >/tmp/cd-s4.out 2>&1; then
  bad "trigger ran without activation unexpectedly"
else
  grep -q cd_not_activated /tmp/cd-s4.out && ok "trigger blocked when CD inactive" || bad "expected cd_not_activated: $(head -2 /tmp/cd-s4.out)"
fi

echo "--- S5 simulated trigger path ---"
if CD_SIMULATION=1 ADALA_CREDENTIAL_INCIDENT_CLEARED=true ADALA_CD_ACTIVE=true ADALA_CD_KILL_SWITCH=0 \
  ./scripts/cd/trigger-coolify.sh >/tmp/cd-s5.out 2>&1; then
  grep -q SIMULATED_DEPLOY /tmp/cd-s5.out && ok "simulation deploy path" || bad "missing SIMULATED_DEPLOY"
else
  bad "simulation trigger failed: $(cat /tmp/cd-s5.out)"
fi

echo "--- S6 post-deploy without URL blocked ---"
if ./scripts/cd/post-deploy-verify.sh >/tmp/cd-s6.out 2>&1; then
  bad "post-deploy passed without URL"
else
  grep -q BLOCKED /tmp/cd-s6.out && ok "post-deploy BLOCKED without URL" || bad "post-deploy unexpected"
fi

echo "--- S7 release registry retains 3 ---"
REG=release-guardian/releases/registry.json
cp "$REG" /tmp/cd-registry-backup.json
trap 'cp /tmp/cd-registry-backup.json "$REG"' EXIT
node scripts/cd/release-registry.mjs record --commit aaa --digest d1 --status success >/dev/null
node scripts/cd/release-registry.mjs record --commit bbb --digest d2 --status success >/dev/null
node scripts/cd/release-registry.mjs record --commit ccc --digest d3 --status success >/dev/null
node scripts/cd/release-registry.mjs record --commit ddd --digest d4 --status success >/dev/null
count=$(node -e "console.log(JSON.parse(require('fs').readFileSync('release-guardian/releases/registry.json','utf8')).releases.length)")
[[ "$count" == "3" ]] && ok "registry retains 3" || bad "registry count=$count"
node scripts/cd/release-registry.mjs previous >/tmp/cd-prev.json
grep -q '"digest": "d3"' /tmp/cd-prev.json && ok "previous release points to d3" || bad "previous mismatch"
cp /tmp/cd-registry-backup.json "$REG"
trap - EXIT

echo "--- S8 emergency stop instructions ---"
./scripts/cd/emergency-stop.sh >/tmp/cd-s8.out
grep -q ADALA_CD_KILL_SWITCH /tmp/cd-s8.out && ok "emergency stop instructions" || bad "emergency stop missing"

echo "--- S9 backup gate blocks when uncleared ---"
if ADALA_CREDENTIAL_INCIDENT_CLEARED=true ADALA_CD_KILL_SWITCH=0 ADALA_DB_BACKUP_VERIFIED=false \
  ./scripts/cd/preflight.sh HEAD >/tmp/cd-s9.json 2>&1; then
  bad "preflight passed without backup verification"
else
  grep -q db_backup_not_verified /tmp/cd-s9.json && ok "backup gate blocks" || bad "backup gate missing"
fi

echo "--- S10 circuit breaker blocks production trigger ---"
node scripts/cd/circuit-breaker.mjs open --reason simulate_test --by simulate >/dev/null
if ADALA_CREDENTIAL_INCIDENT_CLEARED=true ADALA_CD_ACTIVE=true ADALA_CD_KILL_SWITCH=0 \
  env -u CD_SIMULATION -u CD_CIRCUIT_BREAKER_OVERRIDE \
  ./scripts/cd/trigger-coolify.sh >/tmp/cd-s10.out 2>&1; then
  bad "trigger ignored open circuit breaker"
else
  grep -q circuit_breaker_open /tmp/cd-s10.out && ok "circuit breaker blocks trigger" || bad "breaker block missing: $(cat /tmp/cd-s10.out)"
fi
node scripts/cd/circuit-breaker.mjs close --by simulate >/dev/null

echo "--- S11 production eligibility soft-skip ---"
if node scripts/cd/assert-production-eligibility.mjs --soft >/tmp/cd-s11.json 2>&1; then
  grep -q '"eligible": false' /tmp/cd-s11.json && ok "eligibility soft-skip while fail-closed" || bad "eligibility unexpected"
else
  bad "eligibility --soft should exit 0"
fi

echo "--- S12 promote soft-skips when not eligible ---"
if PRODUCTION_PROMOTE_SOFT=1 ALLOW_PUBLIC_CLEAN_DEPLOY_PUSH=0 \
  bash scripts/cd/promote-to-deploy-production.sh HEAD >/tmp/cd-s12.out 2>&1; then
  grep -qE 'RESULT=(SKIPPED|PREPARED_NO_PUSH)' /tmp/cd-s12.out && ok "promote soft path" || bad "promote unexpected: $(tail -5 /tmp/cd-s12.out)"
else
  bad "promote soft should exit 0: $(tail -10 /tmp/cd-s12.out)"
fi

echo "--- S13 tip-bind soft-skips stale SHA ---"
SHA="$(git rev-parse HEAD)"
FAKE="0000000000000000000000000000000000000000"
if bash scripts/cd/assert-release-tip.sh develop "$FAKE" soft >/tmp/cd-s13.out 2>&1; then
  grep -q RESULT=STALE_SHA /tmp/cd-s13.out && ok "stale tip soft-skip" || bad "expected STALE_SHA: $(cat /tmp/cd-s13.out)"
else
  bad "tip soft should exit 0 on stale: $(cat /tmp/cd-s13.out)"
fi
# Feature branches often differ from origin/develop — accept TIP_MATCH or STALE_SHA.
if bash scripts/cd/assert-release-tip.sh develop "$SHA" soft >/tmp/cd-s13b.out 2>&1; then
  grep -qE 'RESULT=(TIP_MATCH|STALE_SHA)' /tmp/cd-s13b.out && ok "tip assert returns known result on HEAD" || bad "unexpected tip output: $(cat /tmp/cd-s13b.out)"
else
  bad "tip soft should exit 0: $(cat /tmp/cd-s13b.out)"
fi

echo "RESULT_PASS=$PASS RESULT_FAIL=$FAIL"
[[ "$FAIL" -eq 0 ]] && echo "RESULT=VERIFIED_PASS" && exit 0
echo "RESULT=VERIFIED_FAIL"
exit 1

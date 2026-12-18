#!/usr/bin/env bash
# THROUGHPUT-014 — bind environment-changing CD to the live tip of a branch.
# Soft-skips (exit 0) when this run's SHA is no longer the branch tip (stale).
# Hard-fails (exit 1) when remote tip cannot be resolved.
set -euo pipefail

BRANCH="${1:?branch required (e.g. develop)}"
SHA="${2:?sha required}"
MODE="${3:-soft}" # soft | hard

echo "=== assert-release-tip branch=$BRANCH sha=$SHA mode=$MODE ==="

git fetch --no-tags --prune origin "$BRANCH" 2>/dev/null || git fetch --no-tags origin "$BRANCH"
TIP="$(git rev-parse "origin/${BRANCH}")"
echo "remote_tip=$TIP"
echo "run_sha=$SHA"

if [[ "$TIP" == "$SHA" ]]; then
  echo "RESULT=TIP_MATCH"
  exit 0
fi

echo "RESULT=STALE_SHA tip=$TIP sha=$SHA"
if [[ "$MODE" == "hard" ]]; then
  echo "REFUSING deploy of non-tip revision"
  exit 1
fi
echo "NOTE: soft-skip — do not deploy superseded candidate"
exit 0

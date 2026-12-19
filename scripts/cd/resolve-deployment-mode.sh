#!/usr/bin/env bash
# Resolve the adaptive deployment policy from existing GitHub variables.
# Does not call Coolify and does not print secrets.
#
# ADALA_DEPLOYMENT_MODE (optional):
#   DEVELOPMENT  staging auto if ADALA_STAGING_CD_ACTIVE; production auto if ADALA_CD_ACTIVE
#   COMMERCIAL   staging auto if ADALA_STAGING_CD_ACTIVE; production auto off
#   MAINTENANCE  both autos off
# Unset mode keeps the current variable behavior.
# ADALA_CD_KILL_SWITCH always forces MAINTENANCE.
set -euo pipefail

truthy() {
  case "${1:-}" in
    1|true|TRUE|yes|YES|on|ON) return 0 ;;
    *) return 1 ;;
  esac
}

MODE_RAW="$(printf '%s' "${ADALA_DEPLOYMENT_MODE:-}" | tr '[:lower:]' '[:upper:]' | tr -d '[:space:]')"
KILL=false
STAGING_VAR=false
PROD_VAR=false
truthy "${ADALA_CD_KILL_SWITCH:-}" && KILL=true
truthy "${ADALA_STAGING_CD_ACTIVE:-}" && STAGING_VAR=true
truthy "${ADALA_CD_ACTIVE:-}" && PROD_VAR=true

MODE=""
SOURCE="derived"
STAGING_AUTO=false
PRODUCTION_AUTO=false
REASON="ok"

if $KILL; then
  MODE="MAINTENANCE"
  SOURCE="kill_switch"
  REASON="kill_switch"
elif [[ -z "$MODE_RAW" ]]; then
  SOURCE="derived"
  if $PROD_VAR; then
    MODE="DEVELOPMENT"
  elif $STAGING_VAR; then
    MODE="COMMERCIAL"
  else
    MODE="MAINTENANCE"
    REASON="deployment_inactive"
  fi
  STAGING_AUTO=$STAGING_VAR
  PRODUCTION_AUTO=$PROD_VAR
elif [[ "$MODE_RAW" == "DEVELOPMENT" || "$MODE_RAW" == "COMMERCIAL" || "$MODE_RAW" == "MAINTENANCE" ]]; then
  MODE="$MODE_RAW"
  SOURCE="ADALA_DEPLOYMENT_MODE"
  if [[ "$MODE" == "MAINTENANCE" ]]; then
    REASON="maintenance_mode"
  else
    STAGING_AUTO=$STAGING_VAR
    if [[ "$MODE" == "DEVELOPMENT" ]]; then
      PRODUCTION_AUTO=$PROD_VAR
      if ! $PROD_VAR; then
        REASON="production_cd_not_activated"
      elif ! $STAGING_VAR; then
        REASON="staging_cd_not_activated"
      fi
    else
      PRODUCTION_AUTO=false
      REASON="commercial_requires_release_authorization"
    fi
  fi
else
  MODE="MAINTENANCE"
  SOURCE="invalid"
  REASON="invalid_deployment_mode"
fi

if [[ "$MODE" == "MAINTENANCE" ]]; then
  STAGING_AUTO=false
  PRODUCTION_AUTO=false
fi

echo "DEPLOYMENT_MODE=$MODE"
echo "DEPLOYMENT_MODE_SOURCE=$SOURCE"
echo "STAGING_AUTO=$STAGING_AUTO"
echo "PRODUCTION_AUTO=$PRODUCTION_AUTO"
echo "DEPLOYMENT_REASON=$REASON"

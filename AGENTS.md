# Adala AI — Agent Instructions

Durable directives (read in order):

1. `docs/engineering/ADALA_MASTER_ENGINEERING_001.md`
2. `docs/engineering/ADALA_MASTER_ENGINEERING_002.md`
3. `docs/engineering/ADALA_AUTONOMOUS_OPERATIONS_007.md`
4. `docs/engineering/ADALA_ZERO_TOUCH_DEPLOYMENT_009.md`

## Non-negotiables

1. **Production auto-promote is DISABLED** until `node scripts/governance/production-activation-gates.mjs` exits 0 **and** `release-guardian/policy.json` → `production_auto_promote` is intentionally set `true` **and** `release-guardian/cd-policy.json` → `production_cd_active` is `true`.
2. Current production decision: **NO-GO**. Do not deploy production, change production secrets, or reset production data.
3. Land application work on **`develop`**. Never force-push protected branches. Never push `main` to force Coolify.
4. Staging CD: CI job `CD — Staging Coolify` when `vars.ADALA_STAGING_CD_ACTIVE=true` + `secrets.COOLIFY_STAGING_DEPLOY_WEBHOOK_URL`.
5. Production CD (CD-013): soft promote on `develop`; live deploy only via `CD — Production Coolify` on `deploy/production` + `vars.ADALA_CD_ACTIVE` + production webhook + closed circuit breaker.
5. **No Coolify / Basic Auth credential requests in chat.** Use the one-session pack: `docs/engineering/release-guardian/OWNER_CD_ACTIVATION_008.md`.
6. Webhook HTTP success ≠ runtime success. Verify actual deployed SHA + health.
7. Sandbox UI ≠ authenticated backend / tenant evidence.
8. Risk UNKNOWN / HIGH = fail closed for auto-prod. Never downgrade risk to force ship.
9. Selective capability recovery only — never wholesale recovery merge.

## Owner intervention (rare)

Only for: unavailable access, mandatory independent review, Class C / irreversible ops, security incidents needing owner authority, paid infrastructure changes.

## Release SHAs (checkpoint)

- App release ancestor: `557530777507319a584652e72595c1cf8f74d427`
- Develop tip after CD automation (#205): `1526bac865c4f9e85365e38362bf0801bf67d26d`

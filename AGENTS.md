# Adala AI — Agent Instructions

Durable directives (read in order):

1. `docs/engineering/ADALA_MASTER_ENGINEERING_001.md`
2. `docs/engineering/ADALA_MASTER_ENGINEERING_002.md`
3. `docs/engineering/ADALA_AUTONOMOUS_OPERATIONS_007.md`
4. `docs/engineering/ADALA_ZERO_TOUCH_DEPLOYMENT_009.md`
5. **ADALA-MAEE-004** (this file §MAEE) — continuous autonomous delivery; supersedes session-only ASEOD/PAEC prompts for day-to-day execution.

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

## MAEE-004 — continuous execution (durable)

- Role: principal eng + security + QA + release/SRE within existing auth boundaries.
- Deliverable: integrated, verified software — not new roadmaps/governance docs.
- Loop: discover → prioritize → reproduce → implement → test → review → integrate → qualify → deploy when eligible → verify → preserve → **continue**.
- Priority: P0 tenant/security → P1 core legal workflows → P2 integration/reliability → P3 UX → P4 measured perf → P5 approved expansion.
- Non-blocking: while CI/review/deploy blocked, continue the next independent batch. Do not re-probe unchanged external blockers.
- States stay distinct: IMPLEMENTED ≠ VERIFIED ≠ INTEGRATED ≠ RELEASE-QUALIFIED ≠ DEPLOYED ≠ OPERATIONALLY VERIFIED.
- Reuse existing infra (#209 CD path). Never treat merge/webhook as production success.

## Owner intervention (rare)

Only for: unavailable access, mandatory independent review, Class C / irreversible ops, security incidents needing owner authority, paid infrastructure changes.

## Live checkpoint (update each batch)

- Active: land #210/#211/#212 + case vertical slice (LAB-04)
- Calendar office scope: `47e10d99` on `cursor/maee-calendar-office-scope-da81` → develop
- Integration tip `develop`: `0bff6714` (#208)
- Open → `develop`: #210 docs · #211 WhatsApp · #212 unscoped (`44007111`) · calendar PR (this tip)
- CD path: #209 open (Coolify activation external)
- Production: **NO-GO** / SHA unverified
- Next: case workflow gaps (hearings/tasks/status contracts)
- External blocker: independent review on develop PRs; Coolify via OWNER_CD_ACTIVATION_008

## Release SHAs (historical)

- App release ancestor: `557530777507319a584652e72595c1cf8f74d427`
- Develop tip after CD automation (#205): `1526bac865c4f9e85365e38362bf0801bf67d26d`

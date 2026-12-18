# Adala AI — Agent Instructions

Durable engineering delegation lives in:

- `docs/engineering/ADALA_MASTER_ENGINEERING_001.md`
- `docs/engineering/ADALA_MASTER_ENGINEERING_002.md`
- `docs/engineering/ADALA_AUTONOMOUS_OPERATIONS_007.md`

## Non-negotiables

1. **Production = NO-GO** until explicit owner authorization.
2. Integrate via **`develop`**. Never force-push protected branches. Never modify production.
3. **No Coolify / Basic Auth credential requests** once blocked — use owner Redeploy fallback once.
4. Prefer **executable evidence** (CI, labs, deploy IDs) over structural inspection.
5. Sandbox UI success ≠ real auth/tenant/backend verification.
6. Do not invent missing business rules; classify unsupported capabilities explicitly.

## Staging release path

1. Land verified work on `develop` through required CI + independent review.
2. Automatic staging: CI job `CD — Staging Coolify` when `ADALA_STAGING_CD_ACTIVE=true`.
3. Fallback: Coolify → `adala-ai-staging-isolated` → Redeploy at the verified SHA.

## Scope discipline

Routine engineering, CI/CD repair, staging deploy/recovery, and selective capability recovery are in scope. Do not expand a release into unrelated features. Do not restart completed investigation phases.

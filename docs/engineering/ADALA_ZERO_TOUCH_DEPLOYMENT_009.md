# ADALA-ZERO-TOUCH-DEPLOYMENT-009

**Authority:** Platform owner — staging CD + *conditional* production CD  
**Parents:** AO-007 / CD-008 / Release Guardian  
**Mode:** Autonomous platform engineering · policy-governed promotion

## Current NO-GO

Automatic **production** promotion remains **DISABLED** until every item in  
`release-guardian/production-activation-gates.json` is `VERIFIED PASS`.

Staging continuous deployment is the first operational target.

## Single pipeline

```
develop → CI gates → CD Staging Coolify → live acceptance
  → risk class (A/B/C) → production eligibility (fail-closed)
  → protected promote → Coolify production → health → record
```

Authoritative staging trigger: `staging-cd` job in `.github/workflows/ci.yml`  
(push to `develop` after `ci-summary`, gated by `vars.ADALA_STAGING_CD_ACTIVE`).

Production trigger (CD-013, authoritative): CI jobs on `deploy/production`  
→ **`CD — Production Coolify`** (webhook + health). Promote job on `develop`  
soft-skips until `production_auto_promote=true`, `cd-policy.production_cd_active=true`,  
activation gates PASS, and owner vars/secrets are set. Never enable casually.  
Do **not** rely on Coolify deploy-on-push to `main`.

## Risk classes (policy-as-code)

| Class | Guardian risk | Auto-prod |
|-------|---------------|-----------|
| A — Standard | LOW | Eligible after gates + staging acceptance (when activated) |
| B — Controlled | MEDIUM | Enhanced gates; hold unless explicit policy allow |
| C — Restricted | HIGH / UNKNOWN | Owner authorization required; fail closed |

Classifier: `scripts/release-guardian/classify-risk.mjs`  
Promoter: `scripts/release-guardian/evaluate-promotion.mjs` (never deploys by itself)

## Deployment contract (staging)

| Setting | Location | Accepted value |
|---------|----------|----------------|
| `ADALA_STAGING_CD_ACTIVE` | GitHub **Actions variable** (`vars.`) | `true` or `1` |
| `COOLIFY_STAGING_DEPLOY_WEBHOOK_URL` | GitHub **Actions secret** (`secrets.`) | Staging app webhook URL (treat as secret) |
| `ADALA_CD_KILL_SWITCH` | GitHub variable | `true` / `1` blocks all CD |
| `STAGING_BASE_URL` | GitHub variable (optional) | e.g. `https://staging.adalahai.com` for smoke |

Coolify typically redeploys the **configured branch HEAD**, not an arbitrary historical SHA.  
Coordinate: keep `develop` at the intended tip during deploy, then verify **actual** deployed revision in Coolify UI / container labels.

Webhook HTTP 200 ≠ runtime success. Require health + revision evidence.

## Owner activation (one session)

See `docs/engineering/release-guardian/OWNER_CD_ACTIVATION_008.md`.

Do not paste secrets into chat. Do not reopen Coolify for every later release once staging CD is active.

## Agent TLS

`staging.adalahai.com` → `198.18.0.0/16` from the agent is egress restriction, not site proof.

# Owner CD activation — one session (staging first, then production)

Do **not** paste secrets into chat. Enter values only in GitHub / Coolify UIs.

Directive coverage: CD-008 / ZTD-009 / **CD-013** (executable production path).

## A. Staging continuous deployment (required first)

### A1. Coolify — staging webhook

1. Open Coolify → application **`adala-ai-staging-isolated`**
2. Confirm source branch = **`develop`** (or the intended release tip)
3. Confirm this app is **not** production / **not** `adalahai.com`
4. Create or copy the **Deploy Webhook** URL for this app only
5. Optional immediate path: **Redeploy** once at a known-good develop tip

### A2. GitHub repository settings

Repo: `eadala/adala-ai` → **Settings** → **Secrets and variables** → **Actions**

| Field | Type | Exact name | Exact non-secret value |
|-------|------|------------|------------------------|
| Staging CD active | Variable | `ADALA_STAGING_CD_ACTIVE` | `true` |
| Staging webhook | Secret | `COOLIFY_STAGING_DEPLOY_WEBHOOK_URL` | *(paste webhook from A1 — never in chat)* |
| Kill switch | Variable | `ADALA_CD_KILL_SWITCH` | leave unset / `false` |
| Smoke base URL | Variable | `STAGING_BASE_URL` | `https://staging.adalahai.com` |

### A3. Prove the staging pipeline

1. Merge or push a trivial verified change to `develop`, **or** re-run the develop CI workflow on tip
2. Confirm job **`CD — Staging Coolify`** runs (not skipped)
3. Confirm Coolify shows a new deployment
4. Confirm **actual deployed commit** matches intended tip
5. Browser: `https://staging.adalahai.com` + `/sandbox` — health, assets, navigation

Until A3 passes: **G_STAGING_ACC = NOT VERIFIED**.

## B. Production continuous deployment (CD-013 — fail-closed until gates PASS)

Do **not** enable production auto-promote until `release-guardian/production-activation-gates.json` is all `VERIFIED PASS` and `node scripts/governance/production-activation-gates.mjs` exits 0.

### B1. Coolify — stop uncontrolled main push deploys

Observed risk: production Coolify was configured as **deploy-on-push** tracking **`main`**.

Before any production CD activation:

1. Open Coolify → **production** application (serves `adalahai.com`)
2. **Disable** automatic deploy-on-push / unrestricted git auto-deploy
3. Point the app source branch to **`deploy/production`** (CI-promoted orphan branch) **or** keep build source but deploy **only** via webhook
4. Create or copy the **Deploy Webhook** URL for the **production** app only — never reuse the staging webhook
5. Confirm staging and production use **separate** DB, storage, and secrets

### B2. GitHub Actions — production authorization

| Field | Type | Exact name | Notes |
|-------|------|------------|-------|
| Production CD active | Variable | `ADALA_CD_ACTIVE` | `true` only after gates PASS |
| Credential incident cleared | Variable | `ADALA_CREDENTIAL_INCIDENT_CLEARED` | Required by prod trigger |
| DB backup verified | Variable | `ADALA_DB_BACKUP_VERIFIED` | Required by preflight |
| Production webhook | Secret | `COOLIFY_DEPLOY_WEBHOOK_URL` | Production app only |
| Production base URL | Variable | `PRODUCTION_BASE_URL` | `https://adalahai.com` (health verify) |
| Auto rollback (optional) | Variable | `ADALA_PRODUCTION_AUTO_ROLLBACK` | `true` enables image-only rollback on CD health failure |
| Kill switch | Variable | `ADALA_CD_KILL_SWITCH` | `true` / `1` blocks all CD |

### B3. Repository policy flags (after gates PASS)

Merge a normal PR that sets **both**:

1. `release-guardian/policy.json` → `"production_auto_promote": true`
2. `release-guardian/cd-policy.json` → `"production_cd_active": true`

Do **not** set these while any activation gate is PARTIAL / EXTERNALLY BLOCKED / FAIL.

### B4. Executable production lifecycle (already implemented)

```
develop → CI (All Gates + migrations)
  → CD Staging Coolify (when staging vars set)
  → CD Promote deploy/production (soft-skips until eligible)
  → CI on deploy/production
  → CD Production Coolify (webhook + health)
  → registry + circuit breaker on failure
```

Jobs (authoritative, embedded in `.github/workflows/ci.yml`):

| Job | Branch | Purpose |
|-----|--------|---------|
| `CD — Staging Coolify` | `develop` | Staging webhook (same CI run) |
| `CD — Promote + Production Coolify` | `develop` | Orphan promote + production webhook **same run** |
| `CD — Production Coolify (PAT/human)` | `deploy/production` | Backup only — `GITHUB_TOKEN` promote push does **not** start this job |

`main` is **not** the Coolify deploy trigger under CD-013. Do not push production releases to `main` to force a deploy.

**Why same-run production deploy:** GitHub will not start new workflows from `GITHUB_TOKEN` pushes. Staging already deploys in-run; production must too after promote.

### B5. Prove production once

1. Confirm activation gates script exits 0
2. Confirm policy flags from B3 are merged
3. Confirm B1 webhook-only + B2 vars/secrets set
4. Land an eligible LOW-risk tip on `develop`
5. Confirm promote job pushes `deploy/production`
6. Confirm **`CD — Production Coolify`** runs and Coolify deploys
7. Confirm `PRODUCTION_BASE_URL/api/healthz` and running revision
8. Confirm circuit breaker remains `closed` in `release-guardian/circuit-breaker.json`

Independent review / branch protection on `main` remains mandatory. Agents cannot self-approve protected merges.

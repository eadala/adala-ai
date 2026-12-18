# Owner CD activation — one session (staging first)

Do **not** paste secrets into chat. Enter values only in GitHub / Coolify UIs.

## A. Staging continuous deployment (required now)

### A1. Coolify — staging webhook

1. Open Coolify → application **`adala-ai-staging-isolated`**
2. Confirm source branch = **`develop`** (or the intended release tip)
3. Confirm this app is **not** production / **not** `adalahai.com`
4. Create or copy the **Deploy Webhook** URL for this app only
5. Optional immediate path: **Redeploy** once at tip `1526bac865c4f9e85365e38362bf0801bf67d26d`  
   (contains app release `55753077` + CD automation)

### A2. GitHub repository settings

Repo: `eadala/adala-ai` → **Settings** → **Secrets and variables** → **Actions**

| Field | Type | Exact name | Exact non-secret value |
|-------|------|------------|------------------------|
| Staging CD active | Variable | `ADALA_STAGING_CD_ACTIVE` | `true` |
| Staging webhook | Secret | `COOLIFY_STAGING_DEPLOY_WEBHOOK_URL` | *(paste webhook from A1 — never in chat)* |
| Kill switch | Variable | `ADALA_CD_KILL_SWITCH` | leave unset / `false` |
| Smoke base URL | Variable | `STAGING_BASE_URL` | `https://staging.adalahai.com` |

### A3. Prove the pipeline

1. Merge or push a trivial verified change to `develop`, **or** re-run the develop CI workflow on tip
2. Confirm job **`CD — Staging Coolify`** runs (not skipped)
3. Confirm Coolify shows a new deployment
4. Confirm **actual deployed commit** matches intended tip
5. Browser: `https://staging.adalahai.com` + `/sandbox` — health, assets, navigation

Until A3 passes: **G10/G11 = NOT VERIFIED**.

## B. Production continuous deployment (later — still NO-GO)

Do **not** set these until `release-guardian/production-activation-gates.json` is all PASS:

| Field | Type | Exact name | Notes |
|-------|------|------------|-------|
| Production CD active | Variable | `ADALA_CD_ACTIVE` | Production path only |
| Credential incident cleared | Variable | `ADALA_CREDENTIAL_INCIDENT_CLEARED` | Required by prod trigger script |
| Production webhook | Secret | `COOLIFY_DEPLOY_WEBHOOK_URL` | Production app only — never reuse staging |
| Policy flag | Repo file | `release-guardian/policy.json` → `production_auto_promote` | Must stay `false` until gates PASS |

Independent review / branch protection on `main` remains mandatory. Agents cannot self-approve.

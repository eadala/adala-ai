# ADALA-AUTONOMOUS-OPERATIONS-007

**Authority:** Platform owner engineering delegation  
**Parents:** ME-001 / ME-002 / ME-003 / LAB-004 / DEPLOY-006  
**Mode:** Autonomous engineering + controlled staging operations

## Checkpoint (release under delivery)

| Field | Value |
|-------|-------|
| Integrated develop SHA | `557530777507319a584652e72595c1cf8f74d427` |
| Tree SHA | `c50441217bcf5668f314ddcf598e12d48607c3be` |
| PR | #204 (MERGED) |
| Staging app | `adala-ai-staging-isolated` |
| Staging URL | `https://staging.adalahai.com` |
| Production | **NO-GO** |

## Authoritative staging pipeline

```
develop push → CI Quality Gates → CD — Staging Coolify (ci.yml job)
  → Coolify staging webhook → health/smoke → release record
```

- **Source of truth for auto-deploy:** `staging-cd` job in `.github/workflows/ci.yml`
- **Manual / simulate:** `.github/workflows/cd-coolify-staging.yml` (`workflow_dispatch`)
- **Production path:** `.github/workflows/cd-coolify.yml` → `deploy/production` only (separate)
- **Activation:** `vars.ADALA_STAGING_CD_ACTIVE=true` + `secrets.COOLIFY_STAGING_DEPLOY_WEBHOOK_URL`
- **Kill switch:** `vars.ADALA_CD_KILL_SWITCH`

Why not `workflow_run` alone: default branch is `main`; staging CD files on `develop` were not registered. Embedding the job in CI on `develop` push avoids a production-risk `main` change.

## Owner-assisted fallback (one action)

If automation credentials are unavailable:

1. Coolify → **adala-ai-staging-isolated** → **Redeploy**
2. Expected revision: `55753077…` (or later verified develop tip that contains it)
3. Confirm app tracks `develop` / intended SHA

Do not request Coolify tokens repeatedly.

## Agent TLS note

Agent DNS for `staging.adalahai.com` may resolve to `198.18.0.0/16` (egress sinkhole). That is **agent network restriction**, not proof the site is down for users. G11 remains NOT VERIFIED from the agent until connectivity exists.

## Reserved for owner

Production deploy, production DB/credentials/infra, irreversible data ops, paid commitments, weakening independent review.

## Continuity

Future sessions: read this file + `AGENTS.md` + ME-001/002. Do not restart completed phases. Selective recovery only — never wholesale recovery merge.

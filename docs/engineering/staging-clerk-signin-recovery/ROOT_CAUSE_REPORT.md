# Root Cause Report — Blank Clerk SignIn on Staging

**Incident:** STAGING-CLERK-BLANK-SIGNIN-2026-11  
**Report time (Asia/Riyadh):** 2026-11-28 17:07 +03  
**PR:** https://github.com/eadala/adala-ai/pull/189  
**Tip:** `c729bf50` on `cursor/staging-clerk-signin-recovery-da81`

---

## Executive finding

Blank SignIn after CORS recovery is **not** a Clerk Dashboard / Cloudflare / Coolify UI misconfiguration as the first hypothesis. It is a **build-time publishable-key omission** that triggers Clerk’s `publishableKeyFromHost` to invent `clerk.staging.adalahai.com`, so the auth layout paints and the form never mounts.

## Evidence (reproduced locally — exit 0)

Command: `pnpm --filter @workspace/adala run test:clerk-key`

| Input | Observed Frontend API |
|-------|------------------------|
| host `staging.adalahai.com`, env key **missing** | `clerk.staging.adalahai.com` (invented, `instanceType=production`) |
| host `staging.adalahai.com`, **pk_live_…** | same invented FAPI |
| host `staging.adalahai.com`, **pk_test_…** | real development FAPI retained |

## Causal chain

1. Coolify / operators may pass `VITE_CLERK_PUBLISHABLE_KEY` as a Docker build-arg.
2. Root `Dockerfile` (production Coolify path) previously had **no** `ARG`/`ENV` for that key (unlike `infra/Dockerfile.web`).
3. Vite build therefore embedded an empty key.
4. SPA called `publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY)`.
5. Clerk invented `clerk.staging.adalahai.com` → network/init failure → **blank SignIn** with branded chrome still visible.

## Non-causes (ruled out for this blank-form class)

- CORS asset 403 (fixed in #188; separate incident; assets load before this failure mode).
- Traefik Basic Auth (blocks unauthenticated probes; does not invent FAPI).
- Missing Coolify/Cloudflare DNS records for `clerk.staging…` (symptom of invention, not root cause).

## Permanent fix contract

1. Dockerfile fail-closed: require `VITE_CLERK_PUBLISHABLE_KEY` before `pnpm --filter @workspace/adala build`.
2. SPA: use Vite key **as-is**; never call `publishableKeyFromHost`.
3. Staging host must use Development key (`pk_test_`); otherwise surface `AuthConfigError`.
4. Regression: `test:clerk-key` in CI Tests job.

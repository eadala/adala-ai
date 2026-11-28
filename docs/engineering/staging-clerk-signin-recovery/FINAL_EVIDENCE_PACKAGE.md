# FINAL EXECUTIVE EVIDENCE PACKAGE — Staging Clerk Blank SignIn

**Directive:** Login recovery only (no Cloudflare / Coolify / GitHub settings churn)  
**Incident ID:** STAGING-CLERK-BLANK-SIGNIN-2026-11  
**Report time (Asia/Riyadh):** 2026-11-28 18:05 +03  
**PR:** https://github.com/eadala/adala-ai/pull/189  
**Branch tip:** `a21c2d7d` (`cursor/staging-clerk-signin-recovery-da81` → `develop`)  
**Code tip (six-file fix):** `c729bf50`  
**Evidence docs tip:** `a21c2d7d`

---

## A. Executive Decision

**CODE FIX COMPLETE — CI GREEN ON TIP (push workflow) — OWNER MERGE + REDEPLOY REMAIN**

| Gate | Status |
|------|--------|
| Evidence-first RCA (reproduced) | **PASS** |
| Permanent fail-closed code fix (6 files) | **PASS** — preserved on tip |
| Local `test:clerk-key` | **PASS** (exit 0) |
| Local `typecheck` (@workspace/adala) | **PASS** (exit 0) |
| CI push tip `a21c2d7d` — All Gates Passed | **PASS** — https://github.com/eadala/adala-ai/actions/runs/46153095689 |
| CI push — DB Migrations | **PASS** (~62m) |
| CI push — Tests + Docker (Clerk ARG) | **PASS** |
| CI PR twin run DB job | May still be finishing in parallel; same SHA already green on push |
| Live staging SignIn / dashboard | **BLOCKED** — Traefik Basic Auth / deploy credentials not available to agent |

**Honest scope:** This closes the blank-SignIn **code** class with evidence. It does **not** claim live staging login until a redeploy with `VITE_CLERK_PUBLISHABLE_KEY=pk_test_…` build-arg is verified by an operator with access.

---

## B. Root Cause (one paragraph)

Root Coolify `Dockerfile` omitted Vite Clerk build-args → empty publishable key in the SPA bundle → `publishableKeyFromHost` invented FAPI `clerk.staging.adalahai.com` → Clerk SignIn chrome rendered, form blank. Full write-up: `ROOT_CAUSE_REPORT.md`.

---

## C. Implementation Record (exactly six product/CI files)

| File | Change |
|------|--------|
| `Dockerfile` | `ARG`/`ENV` `VITE_CLERK_*`; fail build if publishable key empty |
| `artifacts/adala/src/lib/clerkPublishableKey.ts` | **new** fail-closed resolver (env key as-is; staging ⇒ `pk_test_`) |
| `artifacts/adala/src/App.tsx` | use resolver; `AuthConfigError`; SignIn/SignUp mounts; no `ClerkProvider` without key |
| `artifacts/adala/src/tests/clerkPublishableKey.test.ts` | **new** RCA evidence + regression |
| `artifacts/adala/package.json` | script `test:clerk-key` |
| `.github/workflows/ci.yml` | run `test:clerk-key`; Docker build passes synthetic `pk_test_` ARG |

Docs under this directory are evidence only; they do not change runtime behavior.

---

## D. Verification Evidence

### Local (executed 2026-11-28 17:07 +03)

```
pnpm --filter @workspace/adala run test:clerk-key   → exit 0
  ✅ missing/live env key → clerk.staging.adalahai.com (blank SignIn class)
  ✅ staging requires pk_test; missing/invalid fail closed; prod live OK
  ✅ root Dockerfile injects + requires publishable key before Vite build
  ✅ App uses fail-closed resolver; no publishableKeyFromHost in product path

pnpm --filter @workspace/adala run typecheck        → exit 0
```

Artifact copy: `/opt/cursor/artifacts/clerk-key-test-evidence.txt`

### CI (tip `a21c2d7d` — push workflow ✅ All Gates Passed)

Run: https://github.com/eadala/adala-ai/actions/runs/46153095689

- success: Gates 1–9, Tests — existing suite, Docker — production Dockerfile, DB Migrations, ✅ All Gates Passed  
- skipped: Gate 10 (push path)

Docker job success proves the new fail-closed ARG path builds with the CI synthetic `pk_test_` build-arg.  
Parallel `pull_request` twin may still show DB in progress; same SHA already green on push.

---

## E. Explicitly out of scope (per mandate)

- No additional Cloudflare / Coolify / GitHub **settings** changes by the agent.
- No dashboard E2E until login is verified live.
- No platform UI re-architecture.

### Operator step after merge (documentation only — not performed here)

Rebuild staging image with build-arg `VITE_CLERK_PUBLISHABLE_KEY` = Development `pk_test_…` (already in staging env contract). Then confirm SignIn form fields render on `/sign-in`.

---

## F. Decision for coordinator / owner

1. **Approve + merge #189** (`mergeStateStatus=BLOCKED` ⇒ `REVIEW_REQUIRED`; agent cannot approve). Tip CI already green on push.  
2. Redeploy staging with the Clerk publishable build-arg (`pk_test_…`).  
3. Only then: test dashboard → broader platform work.

# Continuation State — Clerk Blank SignIn Recovery

## Done

* RCA proven: missing/live Vite key + `publishableKeyFromHost` → invented `clerk.staging.adalahai.com`.
* Six-file fail-closed fix on tip `c729bf50`.
* Regression `test:clerk-key` + CI Docker build-arg wiring.
* PR: https://github.com/eadala/adala-ai/pull/189 → `develop`
* Evidence package in this directory.

## Do not

* Add Cloudflare / Coolify / GitHub settings work while login is open.
* Reintroduce `publishableKeyFromHost` in App.tsx.
* Claim live staging login without operator redeploy + Basic Auth access.
* Skip dashboard testing before broad UI re-architecture (owner sequence).

## Next (after merge + redeploy)

1. Operator: Coolify rebuild with `VITE_CLERK_PUBLISHABLE_KEY=pk_test_…`.
2. Verify SignIn form fields on `staging.adalahai.com/sign-in`.
3. Test dashboard with Clerk Dev user.
4. Only then: comprehensive platform / UI re-engineering.

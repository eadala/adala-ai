# CI_REMEDIATION_EVIDENCE — Track A

**Branch:** `cursor/ci-gate5-cross-spawn-override-da81`  
**Base:** `cursor/adala-free-ui-intelligence-002-da81` @ `2149fc95`  
**Change class:** targeted `pnpm.overrides` + lockfile delta only

## Files changed

| File | Delta |
|------|-------|
| `package.json` | `"cross-spawn": "7.1.2"` under `pnpm.overrides` |
| `pnpm-lock.yaml` | Resolve `cross-spawn@7.1.2` (was `7.0.6`) |
| `docs/engineering/adala-free-ui-intelligence-003/CI_*.md` | Evidence |

## Commands executed

```bash
pnpm install
pnpm why cross-spawn
pnpm audit --audit-level=critical
pnpm --filter @workspace/adala exec eslint --version
pnpm --filter @workspace/adala exec eslint src/components/adaptive/adaptive-dialog.tsx --max-warnings=0
```

## Results

| Check | Result |
|-------|--------|
| Resolved version | `cross-spawn@7.1.2` |
| Critical advisories | **0** |
| Gate 5 local simulation | **PASS** |
| ESLint smoke | **PASS** |
| UI / auth / tenant / DB code | **unchanged** |
| GitHub Actions Gate 5 on #193 | **PASS** (run `47641540461`) |

## Residual risk

- Non-critical audit findings remain (high/moderate/low) — **out of Gate 5 scope**; track separately if required.
- Override must be reviewed so it is not silently dropped in future lockfile regenerations.

## Policy compliance

- No CI policy weakening.
- No failure suppression.
- No paid tools.
- Isolated PR for dependency change (this branch).

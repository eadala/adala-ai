# CI_ROOT_CAUSE_REPORT — Gate 5 Dependency Audit

**Directive:** ADALA-FREE-UI-INTELLIGENCE-003 Track A  
**Baseline PR:** #192 @ `2149fc95`  
**Isolated remediation branch:** `cursor/ci-gate5-cross-spawn-override-da81`

## Exact failure mechanism

CI job `Gate 5 — Dependency Audit` runs:

```bash
pnpm audit --audit-level=critical 2>&1 | tee /tmp/audit.txt || true
CRITICAL=$(grep -c "critical" /tmp/audit.txt || true)
# fail if CRITICAL > 0
```

On #192 tip, `pnpm audit` reported **1 critical** advisory. The word `critical` appears twice in the text table → script exit 1.

## Advisory

| Field | Value |
|-------|-------|
| GHSA | GHSA-ghv9-86vm-4v8m |
| CVE | CVE-2026-137199 |
| Package | `cross-spawn` |
| Title | Command injection on Windows when spawning batch files |
| Vulnerable | `>=7.0.0 <7.1.0` (also `<6.0.7`) |
| Patched | `>=7.1.0` |
| Severity | **critical** |

## Dependency graph (direct vs transitive)

| Layer | Package | Role |
|-------|---------|------|
| Direct (dev) | `eslint@10.5.0` in `@workspace/adala` / `@workspace/api-server` | Direct eslint |
| Transitive | `cross-spawn@7.0.6` | Pulled by eslint (also reachable via execa/orval and glob/swagger-jsdoc paths) |
| Lockfile before fix | Only `cross-spawn@7.0.6` |

**Classification:** **transitive** vulnerability under a **direct** ESLint dependency. Not introduced by UI registry files in #192.

## Predates PR #192?

**Yes.** Parent recovery tip `b3d9a0af` lockfile already resolved `cross-spawn@7.0.6`. #192 did not add eslint/cross-spawn; Gate 5 failure is pre-existing debt surfaced on the PR’s CI run.

## Security vs compatibility vs configuration

- **Security-related:** Yes (documented Windows cmd.exe double-parse injection).
- **Compatibility-related:** No Gate 5 failure from version mismatch of app runtime.
- **Configuration-related:** Gate script is intentionally strict on *any* critical advisory text match; it is working as designed (do not weaken).

## Exploitability / operational impact

- **Attack surface:** Windows hosts executing `cross-spawn` against non-exe batch files with attacker-controlled arguments.
- **ADALA CI/runtime (Linux containers / typical Linux hosts):** **Low practical exploitability** for this specific vector.
- **Dev machines on Windows using local eslint/orval:** **Elevated** relative risk if malicious args reach spawn.
- **Production Node API path:** Not a direct production runtime dependency of the served app bundle; primarily **toolchain / build-time**.

Still a valid Gate 5 fail — must remediate, not suppress.

## Smallest safe remediation

Add existing-pattern `pnpm.overrides` pin:

```json
"cross-spawn": "7.1.2"
```

Then `pnpm install` to refresh lockfile only for that package. Prefer **7.1.2** (patched 7.x) over jumping to 8.x for minimal blast radius.

**Rejected alternatives:**

- Disabling Gate 5 / lowering audit level → forbidden.
- Broad eslint major upgrade → unnecessary for this finding.
- Ignoring advisory → forbidden.

## Post-remediation evidence (local)

- `pnpm audit --audit-level=critical` → **0 critical** (remaining: low/moderate/high only).
- Gate 5 script simulation → **PASS** (`CRITICAL_LINES=0`).
- `eslint --version` → 10.5.0 still works; smoke lint on adaptive-dialog OK.

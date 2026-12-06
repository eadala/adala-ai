# ADALA — Unified Engineering Baseline Adoption

**Decision (owner):** Adopt recovery tip `476e3082` as the **candidate** unified engineering baseline for subsequent work.

**Confirmed (UTC):** 2026-12-06T13:05:00Z

## Identity

| Item | Value |
|------|-------|
| Recovery tip | `476e3082df2f4a37360266f29e4b31c84dbb0be8` |
| Recovery tree | `f53f4df9bd6f05011dd1efba84e4714de3fcb51c` |
| UBC #196 | MERGED into recovery |
| Executable delta vs freeze `03411bc0` | **0** non-docs files |
| Prior adversarial | APPROVE_WITH_NOTES (no P0/P1) |
| `origin/main` | `c9667a0b…` unchanged |
| `origin/develop` | `10fd2d79…` unchanged |

## Acceptance condition (owner)

Full mandatory CI terminal SUCCESS on the integrated code — **including DB Migrations** — with results attributable to the merged tip. PENDING ≠ PASS.

## CI matrix (live snapshot — not final until terminal)

Source: push run on recovery tip `476e3082` (`47652014063`) and tip-confirm tip `14ae309e` (`47652108939`).

| Check | Status on `476e3082` |
|-------|----------------------|
| Gate 1 — TypeScript | SUCCESS |
| Gate 2 — ESLint | SUCCESS |
| Gate 3 — Build & Bundle Budget | SUCCESS |
| Gate 4 — Security Scan | SUCCESS |
| Gate 5 — Dependency Audit | SUCCESS |
| Gate 6 — Accessibility | SUCCESS |
| Gate 7 — Architecture | SUCCESS |
| Gate 8 — Tenant Isolation | SUCCESS |
| Gate 9 — License | SUCCESS |
| Tests — existing suite | SUCCESS |
| Docker — production Dockerfile | SUCCESS |
| DB Migrations — test:db-migrations | **PENDING (in_progress)** |

## Hold policy

| Action | Status |
|--------|--------|
| Reopen remediation program | **DENIED** without a proven defect |
| Extra audit directives | **DENIED** without new evidence |
| AUXA-001…008 | **DENIED** until explicit owner authorization **and** CI adoption conditions met |
| main / develop land | **DENIED** |
| Production deploy | **NO-GO** |

AUXA remains roadmap-only. No implementation without explicit authorization.

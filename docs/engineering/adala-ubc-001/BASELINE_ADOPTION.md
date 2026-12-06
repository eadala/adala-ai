# ADALA — Unified Engineering Baseline Adoption

**Decision (owner):** Adopt the recovery unified baseline as the **candidate** for subsequent work, after UBC #196 (and tip-confirm #197) landed on recovery.

**Confirmed (UTC):** 2026-12-06T13:09:00Z

## Identity

| Item | Value |
|------|-------|
| Recovery tip (**current**, post-#197) | `069a26ef9ae85d1b313baa526828208073547d5a` |
| Recovery tree (**current**) | `ce780cbcd91c91cea6c776aebccf476c73323fdc` |
| Prior tip (post-#196) | `476e3082df2f4a37360266f29e4b31c84dbb0be8` / tree `f53f4df9…` |
| #197 delta vs `476e3082` | **docs-only** (adoption + convergence report updates) |
| Executable delta vs freeze `03411bc0` | **0** non-docs files |
| UBC #196 / tip-confirm #197 | both **MERGED** into recovery |
| Prior adversarial | APPROVE_WITH_NOTES (no P0/P1) |
| `origin/main` | `c9667a0b…` unchanged |
| `origin/develop` | `10fd2d79…` unchanged |

## Acceptance condition (owner)

Full mandatory CI terminal SUCCESS on the integrated tip — **including DB Migrations** — attributable to the current recovery HEAD. PENDING ≠ PASS. Prior in-progress runs on `476e3082` were **cancelled** when #197 landed; reconfirm on `069a26ef`.

## CI matrix (live snapshot on `069a26ef` — not final)

Push run `47653241456` (and related PR checks) after #197 merge:

| Check | Status |
|-------|--------|
| Most Gates / Tests / Docker | in progress or partial SUCCESS at snapshot time |
| DB Migrations — test:db-migrations | **PENDING (in_progress)** |

Do not treat cancelled `476e3082` run results as terminal certification of the current tip.

## Hold policy

| Action | Status |
|--------|--------|
| Reopen remediation program | **DENIED** without a proven defect |
| Extra audit directives | **DENIED** without new evidence |
| AUXA-001…008 | **DENIED** until explicit owner authorization **and** CI adoption conditions met |
| main / develop land | **DENIED** |
| Production deploy | **NO-GO** |

AUXA remains roadmap-only. No implementation without explicit authorization.

# ADALA-MASTER-ENGINEERING-002 — Convergence & Continuity

**Parent:** ADALA-MASTER-ENGINEERING-001  
**Mode:** Autonomous engineering; owner-assisted Coolify deploy

## Parallel tracks

| Track | Owner | Work |
|-------|-------|------|
| Engineering | Cursor | Reconcile, tests, integration PRs → `develop` |
| Operations | Owner / Coolify | Manual redeploy of verified SHAs to staging |

Do **not** block engineering on Coolify credentials or agent TLS to staging.

## #203 status

Merged: `31736be2` on `develop` (from candidate `c0d09a1a`).

Follow-up hardens: unconditional production ban on JLWM synthetic seed; autopilot ownership invariant; collection revenue `office_id` stamp (batch19 residue).

## Reconciliation

Machine matrix: `scripts/governance/capability-reconciliation-matrix.json`  
Drive selective patch extraction — never wholesale recovery merge.

## Production

NO-GO until mandatory gates + explicit owner authorization.

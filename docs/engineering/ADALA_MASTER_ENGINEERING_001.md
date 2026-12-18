# ADALA-MASTER-ENGINEERING-001 — Operating Constitution (lean)

**Status:** Adopted  
**Scope now:** System stability + staging operational readiness  
**Out of scope:** Full redesign · production deploy without evidence-backed GO

## Authority lines

| Line | Role |
|------|------|
| `develop` | Integration / staging candidate |
| `main` | Protected production |
| `cursor/recovery-production-readiness-da81` | Parallel recovery engineering — do not blind-merge |

## Non-negotiables

1. Evidence before acceptance (G01–G13).
2. Fail-closed tenant + auth boundaries.
3. Incremental, reversible changes.
4. Preserve working software; no speculative rewrites.
5. Durable GitHub commits — never leave work only in ephemeral VMs.

## Staging acceptance

```bash
node scripts/governance/staging-acceptance.mjs
```

Exit `0` = pass · `1` = verified fail · `2` = blocked (unreachable / auth).

## Production

Separate decision: GO / CONDITIONAL GO / NO-GO. Requires owner authorization + green G10/G11 on the intended artifact.

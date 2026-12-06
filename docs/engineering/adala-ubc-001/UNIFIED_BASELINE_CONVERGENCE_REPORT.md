# ADALA-UBC-001 — UNIFIED BASELINE CONVERGENCE REPORT

**Directive:** ADALA-UBC-001  
**Generated (UTC):** 2026-12-06T12:50:00Z  
**Mode:** Controlled integration — no main/develop merge, no deploy, no AUXA

## Verified source tips

| Branch | Tip SHA | Tree SHA |
|--------|---------|----------|
| recovery-production-readiness | `31e27a866e01cc0e6d643ee8f0cb4a1790bda55a` | `df4a1b27163181010fe1aa9ff53bff7b26328b41` |
| adala-free-ui-intelligence-002 | `d93f912b6ee698e990916b3cdf254fd9e91e360a` | `df4a1b27163181010fe1aa9ff53bff7b26328b41` (**identical tree**) |
| ci-gate5-cross-spawn-override | `9e3ae82180984b62075a769fcabe32b3169d7c23` | `fd8a6a0951580b24b85da7924e2ed0b8e064dcb4` |
| adala-free-ui-intelligence-003 | `db969a8917330b8c03c25ffa3913eb73e77a3e68` | (docs PR tip) |
| core-remediation-004-r1 | `c4aa2a72744e565b998acb081a7630713a5a8075` | docs tip after freeze |
| freeze code | `03411bc05814e8cf870d90dea6c8411157114430` | `6cca1eecc0151a267ba773feb07a9776b2b9d41d` |
| main | `c9667a0b3229ad371b7b0f99f0cf187bd99532e5` | unchanged by this stack |
| develop | `10fd2d79425972cbaf998fe9dc72a10e220bdc8f` | unchanged by this stack |

## Integration dependency graph (verified)

```
2149fc95 (#192 foundation tip pre-merge)
 ├─ #194 squash/merge → 60977fe2 (003 docs onto 002)
 ├─ #193 head branch also received #195 squash → 9e3ae821 on ci-gate5
 │    (parent 7e945961; includes Gate5 pin + full #195 remediation code)
 └─ #193 squash into 002 → d93f912b  ⟵ contains Gate5 + #195 code + #194 docs
      └─ #192 squash into recovery → 31e27a86  ⟵ SAME TREE as d93f912b
```

**Critical provenance note:** After #195 landed on the #193 head branch (`ci-gate5`), the subsequent squash of #193 into `002` carried **both** Gate 5 and #195 executable content into `d93f912b`. #192 then carried that tree into recovery as `31e27a86`.

## Squash equivalence (Phase C)

| Comparison | Result |
|------------|--------|
| `03411bc0` vs `9e3ae821` (excl. docs) | **IDENTICAL** executable/config/test/CI paths |
| `03411bc0` vs recovery/002 tip (excl. docs) | **IDENTICAL** |
| recovery tip vs 002 tip | **IDENTICAL whole trees** (`df4a1b27`) |
| recovery/002 vs ci-gate5 tip | Identical except ci-gate5 **missing** 18× `docs/.../adala-free-ui-intelligence-003/*` |

Frozen remediation behavior **survives** in squash `9e3ae821` and in recovery/002 tips.

## Achievement preservation matrix

| Achievement | Status | Evidence |
|-------------|--------|----------|
| Recovery / production-readiness lineage | PRESENT | Candidate rooted at recovery tip |
| Gate 5 `cross-spawn@7.1.2` | PRESENT / EQUIVALENT | `package.json` override on candidate |
| UI foundation 002 / @adala registry | PRESENT | Tree includes #192 content |
| 003 discovery evidence | PRESENT | `docs/engineering/adala-free-ui-intelligence-003/` |
| Create deep-links + intents | PRESENT | `use-create-intent.ts`; `/cases/new` routes; tests PASS |
| Architecture Lock + shared matcher | PRESENT | `architecture-lock.mjs`; eslint; quality-gate fixtures PASS |
| Import/billing AdaptiveDialog | PRESENT | Markers + Lock audit Issues 0 |
| Showcase RTL/dismiss | PRESENT | `modalOpen` / AdaptiveDialog |
| Hearing create misleading action removed | PRESENT | no `new-session` in layout quick actions; nav calendar retained |
| 004 FINAL closure docs | PRESENT | `docs/engineering/adala-core-remediation-004-final/` |
| main/develop | UNCHANGED | tips unchanged |

No MISSING / CONFLICTING executable achievements detected among #192–#195.

## Integration strategy

**No patch merge required.** Candidate branch `cursor/unified-baseline-convergence-ubc-001-da81` points at recovery tip `31e27a86` (tree `df4a1b27`), which already semantically contains #192+#193+#194+#195.

Justification: simplest safe convergence — avoid duplicate cherry-picks of squash-equivalent content.

Protected branches (`main`, `develop`, recovery, 002, ci-gate5) were **not** rewritten.

## Candidate identity

| Ref | Value |
|-----|-------|
| Branch | `cursor/unified-baseline-convergence-ubc-001-da81` |
| Code baseline HEAD | `31e27a866e01cc0e6d643ee8f0cb4a1790bda55a` |
| Code baseline tree | `df4a1b27163181010fe1aa9ff53bff7b26328b41` |
| Report tip HEAD | docs-only atop code baseline (see git tip of UBC branch) |
| PR | https://github.com/eadala/adala-ai/pull/196 |

## Independent adversarial review (Phase J)

| Field | Value |
|-------|-------|
| Agent | `bc-5145fc27-1b9e-5048-a353-84bb6ef41aec` |
| Disposition | **APPROVE_WITH_NOTES** |
| P0/P1 lost-fix / conflict | **none** |

Verified independently: recovery≡002 trees; freeze≡recovery excl-docs; ci-gate5≡recovery except 18× 003 docs; Gate5 / Lock / create-intent / routes / AdaptiveDialog / hearing markers present.

**Non-blocking notes retained:**

1. `adala-free-ui-intelligence-003` tip `db969a89` is **not** a safe code baseline — it lacks remediation markers (create-intent, Lock, Gate5 pin, `/cases/new`) and restores `new-session`. UBC correctly uses recovery; take **003 docs only**, never that tip as code.
2. Freeze→recovery docs delta is 19 files (18×003 + 004-final); gate5→recovery is 18.
3. Remote CI / DB Migrations remain required on the candidate tip.

## Local verification

```bash
pnpm --filter @workspace/adala run test:create-routes          # PASS
pnpm --filter @workspace/adala run test:create-intent           # PASS
pnpm --filter @workspace/adala run test:quick-action-routes     # PASS
pnpm --filter @workspace/adala run test:architecture-lock-fixtures  # PASS
pnpm --filter @workspace/adala run governance:audit             # Issues: 0
bash scripts/governance/quality-gate.sh                         # 7 PASS / 0 FAIL
pnpm audit --audit-level=critical                               # 0 critical
```

## Remote CI

| Item | Status |
|------|--------|
| Historical tip CI for freeze/004 | Supporting only |
| Gate 5 on landed tips | SUCCESS historically on #195/#193 paths |
| Candidate remote CI after UBC push | **PENDING** — required on this branch tip |
| DB Migrations | **PENDING / NOT VERIFIED** on this candidate tip (do not claim PASS) |

## Acceptance gates

| Gate | Status | Evidence |
|------|--------|----------|
| G01 Provenance | PASS | Tips + merge-bases verified |
| G02 Dependency graph | PASS | Squash carry of #195 via #193 documented |
| G03 Squash equivalence | PASS | Code trees identical excl docs |
| G04 Achievements preserved | PASS | Matrix above |
| G05 No duplicate patches | PASS | No cherry-pick duplication |
| G06 Semantic conflicts | PASS | None required |
| G07 Recovery protections | PASS | Candidate = recovery tip tree |
| G08 UI foundation | PASS | Present |
| G09 @adala registry | PASS | Present in tree |
| G10 Architecture Lock | PASS | Local fixtures + audit |
| G11 Route integrity | PASS | create/quick-action tests |
| G12 Gate 5 | PASS | override present; 0 critical local |
| G13 AuthZ | NOT VERIFIED | No live Clerk; code paths unchanged vs freeze |
| G14 Tenant isolation | NOT VERIFIED | Live negative suites not re-run here |
| G15 Legal/financial integrity | PASS | No schema/API rule changes in convergence |
| G16 Regression tests | PASS | Local suite |
| G17 Docker | PENDING | Await candidate CI |
| G18 DB Migrations | PENDING | Await candidate CI terminal |
| G19 Required remote CI | PENDING | Await push CI |
| G20 Independent review | PASS | `bc-5145fc27` → APPROVE_WITH_NOTES (no P0/P1) |
| G21 No in-scope P0/P1 | PASS | Adversarial: none |
| G22 Rollback | PASS | Delete UBC branch; sources untouched |
| G23 Protected branches unchanged | PASS | No merge to main/develop/recovery sources |
| G24 Zero licensing | PASS | 0 SAR |

## Rollback

1. Do not merge UBC PR into main/develop without owner auth.
2. Delete `cursor/unified-baseline-convergence-ubc-001-da81` if abandoned.
3. Source tips `#192–#195` branches remain as merged historically.

## Verdicts

| Decision | Verdict |
|----------|---------|
| INTEGRATION INTEGRITY | **CONDITIONAL GO** — code convergence verified; remote CI pending |
| BASELINE CONVERGENCE | **CONDITIONAL GO** — proposed baseline = recovery/002 tree `df4a1b27` / tip `31e27a86` |
| FUNCTIONAL STABILITY | **CONDITIONAL GO** |
| ARCHITECTURAL STABILITY | **CONDITIONAL GO** |
| SECURITY STABILITY | **CONDITIONAL GO** — no live re-proof in UBC |
| CI READINESS | **CONDITIONAL GO** — local PASS; remote PENDING |
| MERGE READINESS | **NO-GO** — main/develop denied |
| AUXA READINESS | **NO-GO** — await explicit authorization after baseline acceptance |
| PRODUCTION RELEASE READINESS | **NO-GO** |

**Recommended stable engineering baseline:** `31e27a86` (tree `df4a1b27`) on recovery tip / UBC candidate — freeze after remote CI terminal SUCCESS (adversarial already APPROVE_WITH_NOTES).

ONE VERIFIED SYSTEM at code level: recovery ≡ 002 ≡ (ci-gate5 + 003 docs).

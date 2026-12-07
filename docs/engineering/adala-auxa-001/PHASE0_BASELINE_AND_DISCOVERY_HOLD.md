# ADALA-AUXA-001 — Phase 0 Baseline + Discovery Hold

**Directive:** ADALA-AUXA-001  
**Authorization:** Owner APPROVED (implementation)  
**Mode:** Read-only until mandatory baseline CI terminal SUCCESS (incl. DB Migrations)  
**Generated (UTC):** 2026-12-06T13:27:00Z

## Phase 0 — Verified repository state

| Item | Value | Gate |
|------|-------|------|
| Recovery tip (actual) | `069a26ef9ae85d1b313baa526828208073547d5a` | G01 PENDING CI |
| Recovery tree (actual) | `ce780cbcd91c91cea6c776aebccf476c73323fdc` | |
| Directive historical refs | `476e3082` / tree `f53f4df9` (post-#196; superseded by #197 docs tip) | |
| Executable vs freeze `03411bc0` | **0** non-docs files | G02/G03 PASS (code) |
| UBC #196 | MERGED into recovery | G03 PASS |
| Tip-confirm #197 | MERGED into recovery | supporting |
| Tip-pin #198 | OPEN (docs-only; not required for code baseline) | supporting |
| `origin/main` | `c9667a0b…` unchanged | G33 PASS |
| `origin/develop` | `10fd2d79…` unchanged | G33 PASS |
| Adversarial (UBC) | APPROVE_WITH_NOTES | supporting |

### Mandatory CI on tip `069a26ef` (snapshot)

| Check | Status |
|-------|--------|
| Gates 1–9 | SUCCESS (completed jobs observed) |
| Tests / Docker | SUCCESS |
| **DB Migrations** | **PENDING / in_progress** on recovery push `47653241456` |

**Rule applied:** PENDING ≠ PASS → **no executable code modifications** until DB Migrations terminal SUCCESS attributable to the recovery tip (or a docs-identical successor).

Discovery and design analysis **authorized**. Implementation branch for executable edits **deferred**.

## Phase 1 — Discovery inventory (evidence-backed, source)

### Pilot surface (owner-directed)

| Surface | Route(s) | Primary file(s) |
|---------|----------|-----------------|
| Unified shell | all workspace routes via `WorkspaceRoute` | `artifacts/adala/src/components/layout.tsx` (~1848 LOC) |
| Mobile shell | bottom nav / more / FAB | `artifacts/adala/src/components/mobile-nav.tsx` (~722 LOC) |
| Command palette | global in layout | `artifacts/adala/src/components/command-bar.tsx` (~258 LOC) |
| Dashboard | `/dashboard` | `artifacts/adala/src/pages/dashboard.tsx` (~1323 LOC) |
| Cases list + create | `/cases`, `/cases/new` | `artifacts/adala/src/pages/legal-core/cases.tsx` (~601 LOC) |
| Case detail | `/cases/:id` | `artifacts/adala/src/pages/legal-core/case-detail.tsx` (~1992 LOC) |
| Routing contracts | App routes | `artifacts/adala/src/App.tsx` (`WorkspaceRoute` wraps `Layout`) |

Create integrity already remediated: `/cases/new` before `/cases/:id`; `useCreatePathIntent("/cases")` on Cases.

### Competing / dual shells

| Shell | Role | Risk |
|-------|------|------|
| `Layout` | Canonical workspace shell | Primary AUXA target |
| `AdminLayout` | Admin routes only | Keep separate; do not merge blindly |
| Nested `Layout` imports inside some platform pages | Double-wrap risk | Verify during pilot |
| Nav IA defined **3×** | `NAV_SECTIONS` (layout) + `MOBILE_SECTIONS`/`MOBILE_QUICK_ACTIONS` + command-bar `NAV_ALL`/`QUICK_ACTIONS` | Drift risk — share one source in pilot |
| Entity context **2×** | `detectEntity` vs `detectMobileEntity` | Some links (e.g. `/cases/:id/hearings`) lack App routes |
| Unused kits | `ui/sidebar.tsx`, `ui/breadcrumb.tsx` unused by shell | Do not introduce competing systems |

### Design foundation to reuse (do not replace)

| Asset | Location |
|-------|----------|
| Adaptive primitives | `artifacts/adala/src/components/adaptive/*` |
| `@adala` registry package | `lib/adala-ui-registry/` (+ `components.json`) |
| Component registry (governance page) | `artifacts/adala/src/components/design-system/registry.ts` |
| Tokens | `artifacts/adala/src/index.css` (`:root` + `@theme inline`, Tajawal) |
| shadcn/ui | `artifacts/adala/src/components/ui/*` |
| Architecture Lock | `scripts/governance/architecture-lock.mjs` (+ fixtures) |

Independent discovery corroboration: explore agent `bc-94891169-3c2c-58c0-b669-4a21ca90cfde`.

### Preliminary findings (severity only — inform implementation)

| ID | Severity | Finding | Impact |
|----|----------|---------|--------|
| D-01 | P2 | `layout.tsx` concentrates nav IA + chrome (~1.8k LOC) | Hard to evolve shell without regressions |
| D-02 | P2 | Navigation duplicated 3× (layout / mobile / command-bar) | Drift; unify source of truth |
| D-03 | P2 | Dashboard monolithic (~1.3k LOC) | Page chrome contracts first; no rewrite |
| D-04 | P2 | Case detail very large (~2k LOC); hand-rolled table/cards on list | Improve chrome/context; prefer adaptive list patterns |
| D-05 | P1* | Dense NAV_SECTIONS | *IA clarity only; no invented modules |
| D-06 | Info | AdminLayout / showcase AppShell parallel | Out of pilot scope |
| D-07 | P2 | Entity deep-links without matching routes | Fix or remove misleading links in pilot shell |
| D-08 | Info | No global breadcrumb trail in shell | Optional later; not required for pilot |

## Hold / next steps

1. Await **DB Migrations terminal SUCCESS** on recovery tip (and cancel-safe attribution).
2. On SUCCESS: create `cursor/auxa-001-*-da81` from verified recovery tip; begin executable pilot (shell → dashboard → cases).
3. On FAIL: report exact job failure; smallest justified fix only if baseline integrity affected; no AUXA feature work.
4. No main/develop/recovery merge; no deploy; 0 SAR licenses.

## Verdicts (Phase 0 only)

| Decision | Verdict |
|----------|---------|
| Baseline Integrity | **CONDITIONAL** — code freeze-equivalent; CI DB Migrations PENDING |
| Implementation Completeness | **NO-GO** (not started — hold) |
| Merge / Production | **NO-GO** |
| Next Slice Readiness | **BLOCKED** on G28/G29 terminal |

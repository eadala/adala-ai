# BASELINE_INTEGRITY_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** 2026-12-06T10:52:22Z  
**Branch:** `cursor/adala-free-ui-intelligence-002-da81`  
**Baseline HEAD (worktree parent at report time):** `b3d9a0afd1b45486296910827824363bd9ed6810`  
**Consumes:** ADALA-FREE-UI-INTELLIGENCE-001 (GO feasibility)

## Verified baseline (unchanged contract)

| Element | Evidence |
|---------|----------|
| shadcn style | `new-york` via `artifacts/adala/components.json` |
| Tailwind | v4 (`shadcn info` → tailwindVersion v4) |
| Radix base | `base: radix` |
| UI primitives | **57** under `artifacts/adala/src/components/ui` |
| Adaptive DS | **7** under `artifacts/adala/src/components/adaptive` |
| Design registry | `artifacts/adala/src/components/design-system/registry.ts` |
| Architecture Lock | AdaptiveDialog-over-Dialog enforced in `scripts/governance/ui-audit.mjs` |
| Mockup sandbox | `artifacts/mockup-sandbox` retained for drift comparison |
| Auth / tenant / API | **Not modified** in this phase |
| DB / deploy / merge | **Not performed** |

## Integrity statement

002 extends tooling, registry metadata, MCP config, and governance checks only.  
No competing design system introduced. Existing adaptive DS is the canonical source.

## Gate G1

**PASS** — baseline inventory and architecture locks remain intact; 001 evidence reused without redundant rediscovery beyond stale-path verification.

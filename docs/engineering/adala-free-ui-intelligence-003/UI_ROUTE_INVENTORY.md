# UI_ROUTE_INVENTORY

**Directive:** ADALA-FREE-UI-INTELLIGENCE-003 Track B  
**Generated (UTC):** 2026-12-06T11:03:31Z  
**Sources:** `artifacts/adala/src/App.tsx`, `artifacts/adala/src/lib/routeRegistry.ts`, `artifacts/adala/src/pages/**`

## Measured totals

| Metric | Value | Kind |
|--------|-------|------|
| App `<Route path>` unique | **158** | Measured |
| `ROUTE_REGISTRY` entries | **155** | Measured |
| Page `*.tsx` files | **152** | Measured |
| UI primitives | **57** | Measured |
| Adaptive TSX | **7** | Measured |

## Registry modules (measured)

- `settings`: 23
- `platform-admin`: 21
- `financial`: 18
- `legal-core`: 14
- `ai`: 14
- `jlwm`: 13
- `landing`: 10
- `hr`: 10
- `documents`: 7
- `firms`: 6
- `communications`: 6
- `auth`: 4
- `portal`: 3
- `analytics`: 2
- `compliance`: 2
- `bankruptcy`: 2

## Guards (registry, measured)

- `protected`: 88
- `public`: 25
- `admin`: 24
- `redirect`: 9
- `workspace`: 7
- `role`: 2

## Findings (evidence-backed)

| ID | Sev | Finding | Evidence | Root cause | Proposed remediation | Risk | Acceptance |
|----|-----|---------|----------|------------|----------------------|------|------------|
| R-001 | P1 | Route surface is very large (~158 App paths / 155 registry) | App.tsx + routeRegistry.ts counts | Product accretion without nav IA consolidation | Phase 004 Unified Application Shell + progressive disclosure | Medium | Route inventory frozen; nav groups reduced in authorized phase |
| R-002 | P2 | App paths ({m['appRoutePathUnique']}) vs registry ({m['routeRegistryEntries']}) diverge | count delta | Dual sources of truth drift | Make routeRegistry authoritative; generate/check App routes | Low | Fitness check fails on drift |
| R-003 | P2 | Many redirects/aliases for AI entry points | App redirects `/ai-copilot`,`/adoul`, etc. → `/ai-hub` | Historical naming | Keep redirects; hide aliases from nav | Low | Nav shows single AI hub |

Machine JSON: `UI_ROUTE_INVENTORY.json`

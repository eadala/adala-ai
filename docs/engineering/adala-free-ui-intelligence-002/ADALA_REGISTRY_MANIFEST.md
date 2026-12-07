# ADALA_REGISTRY_MANIFEST

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** 2026-12-06T10:52:22Z  
**Package:** `lib/adala-ui-registry` (`@adala/ui-registry`, private, UNLICENSED)  
**Index:** `lib/adala-ui-registry/registry.json`  
**Items on disk:** `lib/adala-ui-registry/r/*.json`  
**Build:** `node scripts/ui/build-adala-registry.mjs`

## Namespace

- **`@adala`** — private adaptive components only
- Wired in `artifacts/adala/components.json` and `artifacts/mockup-sandbox/components.json`
- URL template (branch-pinned raw GitHub, not public npm publish): `https://raw.githubusercontent.com/eadala/adala-ai/cursor/adala-free-ui-intelligence-002-da81/lib/adala-ui-registry/r/{name}.json`

## Registered items (MVP)

| Registry id | Title | Type | Eligibility |
|-------------|-------|------|-------------|
| `@adala/adaptive-dialog` | AdaptiveDialog | registry:component | internal adaptive |
| `@adala/empty-state` | EmptyState | registry:component | internal adaptive |
| `@adala/skeleton-card` | SkeletonCard | registry:component | internal adaptive |
| `@adala/filter-sheet` | FilterSheet | registry:component | internal adaptive |
| `@adala/mobile-data-table` | MobileDataTable | registry:component | internal adaptive |
| `@adala/responsive-form-grid` | ResponsiveFormGrid | registry:component | internal adaptive |

## Classification summary

| Class | Count | Registry eligibility |
|-------|-------|----------------------|
| UI primitives (`components/ui`) | 57 | Keep as local `@/components/ui` (shadcn-owned); do not duplicate into `@adala` |
| Adaptive components | 7 | **Canonical `@adala`** — Architecture Lock surface |
| Design-system registry.ts | 1 | Source of truth for runtime exports; registry metadata mirrors it |

## Per-item checklist (adaptive MVP)

For each `@adala` item: canonical source = `artifacts/adala/src/components/adaptive/*`; public interface = named React exports; deps = local ui + radix via existing tree; tokens = CSS variables; RTL = inherits `document.dir`; a11y = Radix patterns where applicable; responsive = adaptive breakpoints; consumers = production pages (AdaptiveDialog used widely); tests = ui-audit + existing app tests; registry eligibility = **yes** for adaptive only.

## Non-goals

- No public registry hosting / paid CDN
- No business-logic endpoints
- No automatic publish pipeline

## Gate G5

**PASS** — MVP `@adala` namespace + 6 adaptive items built; reuses adaptive DS; not publicly published as a product.

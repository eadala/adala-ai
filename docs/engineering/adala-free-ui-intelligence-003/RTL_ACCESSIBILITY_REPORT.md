# RTL_ACCESSIBILITY_REPORT

**Generated (UTC):** 2026-12-06T11:03:31Z

## Measured (heuristics)

| Signal | Value |
|--------|-------|
| `index.html` lang | present |
| dir/RTL matches | 291 across 148 files |
| aria-* attrs | 56 across 20 files |
| role= attrs | 47 across 20 files |
| Cairo/Tajawal refs | 66 across 41 files |

## CI

Gate 6 Accessibility on #192: **SUCCESS** (lang + RTL presence checks).

## Findings

| ID | Sev | Finding | Evidence | Remediation |
|----|-----|---------|----------|-------------|
| A-001 | P2 | aria coverage sparse vs route count | 20 files with aria vs 158 routes | Expand a11y on interactive legal workflows in later slices |
| A-002 | P3 | External registry components often LTR-first | 002 policy | Always adapt to ADALA tokens/RTL before adopt |

**Not verified:** full axe-core page crawl (not run in this phase).

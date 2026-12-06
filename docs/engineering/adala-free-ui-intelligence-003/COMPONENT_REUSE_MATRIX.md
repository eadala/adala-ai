# COMPONENT_REUSE_MATRIX

**Generated (UTC):** 2026-12-06T11:03:31Z  
**Method:** ripgrep files importing `@/components/ui/<name>` (measured consumer file counts).

## Summary

- UI primitives scanned: **57**
- Adaptive special: AdaptiveDialog in **71** files; raw `ui/dialog` imports in **89** files; EmptyState **7**; SkeletonCard **5**

## Top 15 reused primitives

| Primitive | Consumer files |
|-----------|----------------|
| `button` | 189 |
| `badge` | 174 |
| `card` | 145 |
| `input` | 119 |
| `label` | 99 |
| `textarea` | 91 |
| `dialog` | 90 |
| `tabs` | 89 |
| `select` | 84 |
| `skeleton` | 55 |
| `switch` | 50 |
| `table` | 47 |
| `progress` | 27 |
| `separator` | 24 |
| `scroll-area` | 20 |

## Zero direct import hits (may still be used via barrels/dynamic)

`accordion`, `alert-dialog`, `aspect-ratio`, `breadcrumb`, `button-group`, `calendar`, `carousel`, `chart`, `collapsible`, `context-menu`, `drawer`, `empty`, `field`, `form`, `hover-card`, `input-group`, `input-otp`, `item`, `kbd`, `menubar`, `mobile-data-card`, `navigation-menu`, `pagination`, `radio-group`, `resizable`, `sidebar`, `sonner`, `spinner`, `toggle-group`

## Findings

| ID | Sev | Finding | Evidence | Root cause | Remediation | Risk | Acceptance |
|----|-----|---------|----------|------------|-------------|------|------------|
| C-001 | P1 | Architecture Lock incomplete: raw dialog imports still widespread | 89 files import `ui/dialog` vs 71 AdaptiveDialog | Incomplete migration | Enforce ui-audit fail on new raw Dialog in pages; migrate hot paths | Med | New page PRs cannot add raw Dialog |
| C-002 | P2 | EmptyState underused vs page count | EmptyState 7 files / 152 pages | Inconsistent feedback patterns | Adopt EmptyState via @adala in list workspaces | Low | List pages share empty pattern |
| C-003 | P3 | Large unused primitive inventory | Many 0-hit primitives | shadcn install-ahead | Keep; document as available; don't duplicate | Low | No competing primitives added |

JSON: `COMPONENT_REUSE_MATRIX.json`

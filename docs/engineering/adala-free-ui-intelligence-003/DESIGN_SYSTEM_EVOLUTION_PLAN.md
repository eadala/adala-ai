# DESIGN_SYSTEM_EVOLUTION_PLAN

**Generated (UTC):** 2026-12-06T11:03:31Z  
**Constraint:** Architectural proposals only — **no broad visual implementation in 003**.

## Assets to evolve (not replace)

- 57 UI primitives (shadcn new-york)
- 6 `@adala` adaptive registry items
- Adaptive Design System + Architecture Lock
- Tailwind v4 tokens + Arabic fonts

## Proposed unified surfaces (004+)

1. **Unified Application Shell** — replace mega `layout.tsx` nav monolith with config-driven shell.
2. **Context-aware navigation** — role + subscription progressive disclosure (reduce 115+ href noise).
3. **Unified Page Header** — title/actions/breadcrumbs standard.
4. **Unified Data Workspace** — table/filters/empty/loading via adaptive components.
5. **Unified Form Architecture** — ResponsiveFormGrid + validated field patterns.
6. **Unified Action System** — primary/secondary destructive consistency.
7. **Unified Feedback States** — EmptyState + SkeletonCard + toast/alert.
8. **Unified Legal Workspace** — case ops room IA (005).
9. **Unified Responsive Layout** — mobile-nav + AdaptiveDialog lock.

## Discovery hierarchy (Track C) — mandatory

Existing → adaptive → `@adala` → free shadcn → free ReUI (CLI) → other verified OSS.  
MCP optional. Paid forbidden.

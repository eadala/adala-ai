# AI-Assisted UI Workflow (controlled)

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**License budget:** 0 SAR

```
DISCOVER EXISTING COMPONENT
→ CHECK @adala REGISTRY (lib/adala-ui-registry/r + design-system/registry.ts)
→ REUSE CANONICAL COMPONENT (@/components/ui/* or @/components/adaptive)
→ SEARCH APPROVED FREE REGISTRIES IF NECESSARY (@shadcn, @reui free only)
→ VERIFY LICENSE AND SECURITY (MIT/free; no secrets; no tenant data)
→ ADAPT TO ADALA TOKENS AND RTL (CSS variables, document.dir, Cairo/Tajawal)
→ RESPECT ARCHITECTURE LOCK (AdaptiveDialog over raw Dialog)
→ TEST (ui-audit + targeted checks)
→ REGISTER IF REUSABLE (build @adala item via scripts/ui/build-adala-registry.mjs)
→ PRODUCE EVIDENCE
```

## Hard stops
- Tool returns `locked` / Pro / Ultimate / paid unlock → **STOP**, report, do not purchase.
- External component would bypass Architecture Lock → **STOP**.
- Import would upgrade React/Tailwind/Vite or add unnecessary deps → **STOP** (out of phase).

## Approved free registries
| Namespace | Source | Notes |
|-----------|--------|-------|
| `@shadcn` | Official | Built into shadcn CLI |
| `@reui` | Free catalog | Configure in `components.json`; paid tiers forbidden |
| `@adala` | Private | Adaptive DS only; not public product |

## Commands (evidence-friendly)
```bash
pnpm dlx shadcn@latest info --cwd artifacts/adala --json
pnpm dlx shadcn@latest search @shadcn -q button --cwd artifacts/adala --json
pnpm dlx shadcn@latest search @reui -q kanban --cwd artifacts/adala --json
node scripts/ui/build-adala-registry.mjs
node scripts/ui/design-intelligence.mjs --all
pnpm --filter @workspace/adala run governance:audit
```

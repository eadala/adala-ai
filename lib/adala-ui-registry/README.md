# @adala UI Registry (private)

Internal shadcn-compatible registry for Adala adaptive design-system components.

- **Namespace:** `@adala`
- **Cost:** 0 SAR (no paid hosting; GitHub branch raw URLs for agent tooling)
- **Policy:** Free upstream registries (`@shadcn`, `@reui` free tier) only. No Pro/Ultimate.
- **Canonical runtime imports remain** `@/components/adaptive` and `@/components/ui/*` inside the Adala app.
- **Do not** expose tenant data, auth secrets, or business modules through registry items.

Build:

```bash
pnpm --filter @adala/ui-registry run build:registry
```

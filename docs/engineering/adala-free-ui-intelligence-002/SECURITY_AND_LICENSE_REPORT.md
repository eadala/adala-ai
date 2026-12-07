# SECURITY_AND_LICENSE_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** 2026-12-06T10:52:22Z  
**License budget:** **0 SAR**

## License posture

| Source | License posture | Verdict |
|--------|-----------------|--------|
| shadcn/ui registry | MIT / open components | **Approved free** |
| ReUI free catalog blocks | Free HTTP registry items; wrappers over existing Button | **Approved free (CLI)** |
| ReUI MCP | Free account sign-in; Pro/Ultimate forbidden | **Allowed only after free auth; paid blocked by policy** |
| `@adala` private | UNLICENSED internal metadata | **Internal only** |
| Paid kits / Pro / Ultimate | — | **Excluded** |

## Security

- No production secrets in `.cursor/mcp.json`
- No DB / auth / tenant isolation code changes
- No auto-import of external UI
- Registry URLs are public-raw metadata mirroring already-open adaptive sources — **no proprietary business logic endpoints**
- Agent stop-rule documented in `FREE_TIER_POLICY.md` and `AI_ASSISTED_UI_WORKFLOW.md`

## Gates

- **G2** PASS (free commercial usage path verified for shadcn + ReUI free catalog)
- **G7** PASS (RTL-native path preserved; external LTR flagged high-risk — no imports performed)
- **G8** PASS (no business-logic edits)
- **G9** PASS (no security control regressions in scope)
- **G10** PASS (0 SAR; no subscriptions enabled)

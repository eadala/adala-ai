# MCP_CONNECTIVITY_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** 2026-12-06T10:52:22Z  
**Config file:** `.cursor/mcp.json` (additive; no overwrite of other servers)

## Configured servers

| Server | Transport | Source | Auth | Status |
|--------|-----------|--------|------|--------|
| `shadcn` | stdio `npx shadcn@latest mcp` | Official shadcn CLI | None for CLI search | **CLI VERIFIED** |
| `reui` | HTTP `https://mcp.reui.io` | Official ReUI MCP | Free account sign-in required | **CONFIGURED; MCP AUTH BLOCKED** |

## Connectivity evidence (executed)

1. **shadcn CLI search `@shadcn`** — Found 33 items matching "button" in `@shadcn` (includes `@shadcn/button`).
2. **shadcn CLI search `@reui`** — Found 839 items matching "button" in `@reui` (free catalog via registry URL, no paid unlock).
3. **HTTP `https://ui.shadcn.com/r/styles/new-york/button.json`** — HTTP 200, open registry item JSON.
4. **HTTP ReUI free catalog item** — HTTP 200 after redirect; free block JSON; depends on existing `@/components/ui/button`.
5. **HTTP POST `https://mcp.reui.io` initialize** — HTTP **401** JSON-RPC `-32001`: Authentication required. Sign in with ReUI to use this server.
6. **In-session Cursor dynamic tools** — namespaces `shadcn` / `reui` **not loaded** in this cloud agent session (config on disk only until client MCP reload).

## Manual actions required (owner)

1. In Cursor Desktop/IDE: reload MCP servers / reopen project so `.cursor/mcp.json` is picked up.
2. For ReUI MCP tool calls: create/sign in to a **free** ReUI account when Cursor prompts OAuth — **do not** purchase Pro/Ultimate.
3. Decline any paid unlock prompts; keep using CLI `@reui` free registry if MCP auth is deferred.

## Permissions / safety

- No production credentials in MCP config (`headers` empty).
- No tenant/legal/client data exposed to MCP.
- No automatic UI import enabled.
- Paid services not enabled.

## Gate G3

**NOT VERIFIED** (partial evidence) — shadcn CLI + free HTTP registries verified; ReUI MCP endpoint requires free sign-in; in-agent MCP tool surface not yet live without client reload.

## Closure addendum (002-CLOSURE)

- Re-probed in-session dynamic tool namespaces: **shadcn/reui absent** in Cloud Agent catalog.
- Re-probed `https://mcp.reui.io` initialize: still **HTTP 401** (free sign-in required).
- CLI fallbacks remain the operational path until Desktop MCP reload + free ReUI auth.
- Owner must perform Settings → Tools & MCP reload; this agent cannot complete Desktop OAuth for the owner.

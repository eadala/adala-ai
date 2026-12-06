# SUBAGENT_EVIDENCE_ADDENDUM

**Generated (UTC):** 2026-12-06T11:05:00Z  
**Purpose:** Incorporate independent read-only exploration results into 003 baselines without changing product code.

## Sources

| Explorer | Focus |
|----------|--------|
| [UI route inventory discovery](bc-35b3344f-f543-5c19-84d1-88fc26f9a90a) | App.tsx / route gates / orphans / mockup overlap |
| [Component reuse matrix scan](bc-b79ad148-d17b-5dea-86b4-5a0f6ec4c966) | UI primitives + AdaptiveDialog lock + duplicates |
| [Sidebar nav and journeys](bc-79d2b4a7-9d02-5845-a99a-e76bd53556bd) | NAV_SECTIONS metrics + journey friction |

---

## Routes (refined)

| Metric | Measured |
|--------|----------|
| Router | wouter (`App.tsx`) |
| `<Route path>` in AppRoutes | **158** (+ catch-all 404 → **159** Route nodes) |
| Redirect-only AI aliases | **5** → `/ai-hub` |
| Page `*.tsx` files | **152** |
| Routed page modules | **144** |
| Orphan page files | **8** (`ai-agents/assistant/chat/copilot`, `adoul`, `landing-bento/hubspot/stripe`) |
| Shadowed `/` in AppRoutes | `HomeRedirect` never matched (outer Switch serves landing) |
| mockup-sandbox routes | `/` + `/preview/:componentPath` only — **no path overlap** |

### Gate breakdown (AppRoutes paths)

PublicPage ~18 · WorkspaceRoute 7 · ProtectedRoute 95 · RoleRoute 2 · AdminRoute 24 · Redirect 5

---

## Navigation (refined)

Firm sidebar `NAV_SECTIONS` in `layout.tsx`:

| Metric | Measured |
|--------|----------|
| Top-level sections | **12** |
| Nested groups | **16** |
| Leaf `href` items | **108** total / **106** unique |
| Max depth | **3** (section → group → item) |
| Workspace filter chips | **6** (overlay, not hard hide) |
| Duplicate hrefs in tree | `/executive-dashboard`, `/financial-intelligence` |

**Role shaping:** No lawyer/accountant/HR-specific sidebar trees. Visibility = sparse `permission` / plan `feature` / `superAdminOnly` only.

Admin shell (`admin-layout.tsx`): **5** groups / **20** items.

---

## Component reuse (refined)

| Metric | Measured (pages+features) |
|--------|---------------------------|
| UI primitives | **57** |
| Used (≥1 import) | **23 / 57** |
| Unused in pages/features | **34 / 57** |
| AdaptiveDialog files | **68** · **135** JSX roots |
| Raw `<Dialog>` roots in pages/features | **0** |
| Known raw Dialog exception | `components/import-dialog.tsx` (used by cases/clients) |
| Adaptive EmptyState / FilterSheet / MobileDataTable / ResponsiveFormGrid product use | **near-zero** (registry/demo) |

### High-confidence duplicates / lock gaps

1. `import-dialog.tsx` — raw Dialog vs Architecture Lock  
2. `CheckoutInvoiceModal.tsx` / `CheckoutSuccessOverlay.tsx` — fixed-inset custom modals  
3. Local `EmptyState` / `Empty` in `analytics.tsx`, `BankruptcyAdminTab.tsx`, `office-management.tsx`  
4. `ui/empty.tsx` unused — competes with adaptive EmptyState  

**Note:** High `ui/dialog` import counts are mostly Header/Title/Footer companions to AdaptiveDialog, not raw roots.

---

## Journey friction (code-inferred, high evidence)

| ID | Sev | Finding | Evidence |
|----|-----|---------|----------|
| J-001 | P1 | `/cases/new` quick action hits `cases/:id` with id=`new` — create UI is dialog on list | App routes vs `ALL_QUICK_ACTIONS` |
| J-002 | P1 | `/messages?new=1` not consumed — compose state local only | `messages.tsx` |
| J-003 | P1 | `/invoices/new` may not auto-open create dialog | invoices `useState(false)` without location effect |
| J-004 | P1 | Dual document homes `/documents` vs `/document-center` | nav + routes |
| J-005 | P1 | Finance density (16 leaves) + duplicate `/financial-intelligence` | NAV_SECTIONS |
| J-006 | P2 | HR has three “centers” before `/leaves`; mobile More → `/hr-center` | layout + mobile-nav |
| J-007 | P2 | Client portal staff tooling vs public `/portal/login` dual model | marketplace routes |
| J-008 | P2 | Settings branding/WhatsApp/subscription overlap theme-builder & channel pages | office-settings tabs |

No `TODO`/`FIXME`/`HACK` markers under pages/components for these journeys (eslint-disable debt comments only).

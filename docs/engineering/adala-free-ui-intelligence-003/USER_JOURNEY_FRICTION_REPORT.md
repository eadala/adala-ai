# USER_JOURNEY_FRICTION_REPORT

**Generated (UTC):** 2026-12-06T11:03:31Z  
**Method:** Code-structure vertical traces (Intent→Route→Page→API hints). **No live user sessions** in this pass — mark UX severity as code-inferred.

## Roles observed in routing/guards

- Public / landing visitors
- Workspace users (lawyers / staff via `WorkspaceRoute` / `ProtectedRoute`)
- Role-gated (`payroll:view`, `users:view`)
- Admin / super-admin (`AdminRoute`)
- Client portal (`/portal/*`)
- Firm public storefront (`/firms/:slug/*`)

## Navigation baseline (refined)

- **12** sidebar sections · **~108** leaf hrefs · depth **3** · **not** role-shaped (permission/feature/SA only).
- See `SUBAGENT_EVIDENCE_ADDENDUM.md` for full metrics.

## Journey friction (code-inferred)

| Journey | Entry | Friction | Sev | Evidence | Remediation |
|---------|-------|----------|-----|----------|-------------|
| Lawyer case ops | `/cases` → `/cases/:id` | Case detail ~90KB; **`/cases/new` quick action misroutes to CaseDetail id=`new`** | P1 | routes vs quick actions; case-detail size | Fix deep-link; Legal Workspace (005) |
| Documents | `/documents`, `/document-center`, `/storage-settings` | Dual document homes | P1 | App routes + layout | Unify Document Workspace IA |
| Messaging | `/messages` | Heavy page; **`?new=1` not opening compose** | P1 | `messages.tsx` local compose state | Honor query; split panes |
| Finance invoice | `/invoices`, `/payment-center`, `/billing` | Overlap; **`/invoices/new` may not open dialog**; duplicate `/financial-intelligence` nav | P1 | invoices state + NAV_SECTIONS | Unified finance entry + deep-link fix |
| HR leave/payroll | `/leaves`, `/payroll` | Three HR hubs; mobile More → `/hr-center` not leaves | P2 | layout + mobile-nav | Collapse HR hubs |
| Client portal | `/portal/login` vs staff `/client-portal` | Dual portal models (token + account) | P2 | marketplace routes | Clarify IA; keep auth isolated |
| Firm owner admin | `/office-settings` vs theme/WhatsApp/billing | Settings tab overlap with separate nav | P1 | office-settings tabs | Unified settings IA |
| Super admin | `/super-admin` + AdminRoute set | 24 admin routes; firm nav also lists some SA items | P2 | AdminRoute + `superAdminOnly` | Keep gated; hide from normal nav |

## Preserve

Legal/financial business rules, auth guards, tenant isolation — **no code changes** in 003 discovery.

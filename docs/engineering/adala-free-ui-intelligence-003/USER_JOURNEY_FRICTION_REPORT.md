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

## Journey friction (code-inferred)

| Journey | Entry | Friction | Sev | Evidence | Remediation |
|---------|-------|----------|-----|----------|-------------|
| Lawyer case ops | `/cases` → `/cases/:id` | Case detail page ~90KB; high density risk | P1 | `legal-core/case-detail.tsx` size | Legal Workspace slice (005); progressive disclosure |
| Documents | `/documents`, `/document-center`, `/storage-settings` | Multiple document entry points | P1 | App routes + layout hrefs | Unify Document Workspace IA |
| Messaging | `/messages` | Page ~71KB; ops surface heavy | P1 | `operations/messages.tsx` | Split panes; reuse adaptive table/empty |
| Finance invoice | `/invoices`, `/payment-center`, `/billing` | Overlapping finance centers | P1 | multiple finance routes/modules | Unified finance workspace proposal |
| HR leave/payroll | `/leaves`, `/payroll` | Payroll role-gated; HR has many hubs (`/hr`, `/hr-center`, `/hr-enterprise`) | P2 | App.tsx HR block | Collapse HR hubs |
| Client portal | `/portal/login` → cases | Separate auth surface | P2 | portal routes | Keep isolated; simplify nav chrome |
| Firm owner admin | `/office-management`, `/firm-admin`, `/settings` | Overlapping admin settings | P1 | layout hrefs + large pages | Unified settings IA |
| Super admin | `/super-admin`, many platform-admin routes | 24 admin routes | P2 | registry admin count | Keep gated; hide from normal nav |

## Preserve

Legal/financial business rules, auth guards, tenant isolation — **no code changes** in 003 discovery.

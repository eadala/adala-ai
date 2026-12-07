# IMPLEMENTED_REMEDIATION

| Area | Change |
|------|--------|
| Routes | Register /cases/new and /clients/new before :id |
| Hook | hooks/use-create-intent.ts — path + query create intents; bidirectional URL sync; segment-safe path match |
| Cases/Clients | useCreatePathIntent opens create dialog; replace URL on close |
| Contracts/Documents | Phase J: useCreatePathIntent for /contracts/new and /documents/new |
| Invoices | listenDeepLink on header NewInvoiceDialog via useCreatePathIntent |
| Messages | useCreateQueryIntent(new) for compose |
| import-dialog | AdaptiveDialog + AdaptiveDialogContent |
| Billing | CheckoutInvoiceModal + CheckoutSuccessOverlay use AdaptiveDialog (a11y + verify-guard) |
| ui-audit | components/ scan; named-import Dialog/DialogContent detection |
| ESLint / quality-gate | Architecture Lock extended to shared components (excl. ui/adaptive) |
| Tests | Extended createRoutes/createIntent |
| CI | Inherited cross-spawn 7.1.2 from PR #193 |
| Backlog | hearings-calendar?new=1 (no create UI); platform-showcase overlay |

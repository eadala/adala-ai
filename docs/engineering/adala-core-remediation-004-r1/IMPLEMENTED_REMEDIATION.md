# IMPLEMENTED_REMEDIATION

| Area | Change |
|------|--------|
| Routes | Register /cases/new and /clients/new before :id |
| Hook | hooks/use-create-intent.ts — path + query create intents |
| Cases/Clients | useCreatePathIntent opens create dialog; replace URL on close |
| Invoices | listenDeepLink on header NewInvoiceDialog only |
| Messages | useCreateQueryIntent(new) for compose |
| import-dialog | AdaptiveDialog + AdaptiveDialogContent |
| Billing | CheckoutInvoiceModal + CheckoutSuccessOverlay use AdaptiveDialog |
| ui-audit | Extend Architecture Lock scan to components/ (excl. ui/) |
| Tests | Extended createRoutes.test.ts; added createIntent.test.ts |
| CI | Inherited cross-spawn 7.1.2 from PR #193 |

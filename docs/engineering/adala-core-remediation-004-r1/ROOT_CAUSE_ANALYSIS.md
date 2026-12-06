# ROOT_CAUSE_ANALYSIS

## D1/D4 — Static vs dynamic route order
wouter Switch matched /cases/:id for /cases/new. Documents/invoices already registered explicit /new routes first; cases/clients did not.

## D2 — Query not consumed
Quick actions append ?new=1 but MailPanel only used local useState(false).

## D3 — Route without intent wiring
/invoices/new rendered Invoices; NewInvoiceDialog owned internal open without reading location.

## D5 — Coverage gap
ui-audit Architecture Lock scanned pages/features only; components/import-dialog.tsx used raw Dialog.

## D6 — Custom overlays
Billing checkout/success used fixed inset-0 instead of AdaptiveDialog.

## D7 — Transitive CVE
cross-spawn 7.0.6 via eslint; patched 7.1.2 via pnpm.overrides (predated PR #192).

# Release notes

## 0.1.0 — first paid-release build

- Invite-only single workspace `quikpack-main` with admin-managed users and roles.
- Company profile, branches, GHS/USD/NPR settings, fiscal calendar and effective-dated Ghana tax rates.
- Masters, voucher posting/reversals, stock movements and client-branded invoices with PDF.
- Financial, tax, inventory, aging, ledger and day book reports; JSON/CSV export and audit log.
- Manual subscription payment proofs, data deletion requests and optional TOTP enrollment.
- Responsive installable web shell with command bar and quick actions.

## Demo-branch updates — 2026-11-30

- Posted purchases now download a dedicated **PURCHASE INVOICE** PDF with separate tax lines and the unpaid balance.
- Purchase lines support tax-exclusive and tax-inclusive prices using the effective VAT, NHIL and GETFund rates from Masters → Tax rates.
- The Purchase page uses the searchable invoice-style supplier picker; admins can add a supplier without leaving the page.
- **All purchases** lists total, paid, balance and status, filters by supplier and date, and links to AP aging and the supplier ledger. Pay posts a partial or full cash/bank payment against the purchase.
- Reports gained the **Cash & Bank book** with separate running balances; report deep links open the correct ledger or aging report.
- Source-linked returns are now posted from the original document: **Return items** creates a debit note against a purchase, and **Credit note** creates a credit note against a posted invoice. Partial returns are allowed, quantities are checked against prior returns, and prices are locked to the source document.
- Purchase returns reduce supplier payable and move stock out; sales returns reduce customer receivable and restock items at current cost. Ledgers, aging, VAT/NHIL/GETFund and full-payment limits account for the returns.
- Generic voucher creation rejects return source fields. Debit note and credit note PDFs show the source document and locked source prices.
- Waybill downloads no longer fail on a transient Firestore quota error. Reads are shorter, cached briefly, and fall back to demo data immediately when dev Firestore is exhausted; writes, numbering and demo stock movements fall back only in demo mode.

No changes in this section have been merged to `main` or deployed to production.

## Demo-branch updates — 2026-11-25

- TOTP enrollment now renders a scannable SVG QR code with a manual key fallback.
- Dev-only demo seed script loads PDF-derived Everpack items, stock and five role users.
- CSV import for items and parties, with upsert by SKU/name and validation.
- Import permissions now accept role admins as well as custom-claim admins and accountants.
- Final QA: invoice PDF branding, mobile layout, tenant tagging, RBAC and audit-log checks.

Demo-branch work has not been merged to `main` or deployed to production. Monitoring and hosted payment checkout/webhooks remain blocked on credentials.

Deferred to later phases: provider payment webhooks, Cloud Storage uploads, barcode scanning, AI entry, Tally migration, recurring invoices, full bank reconciliation and native mobile apps.

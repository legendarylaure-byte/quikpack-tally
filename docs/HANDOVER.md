# Handover checklist

Last updated: 2026-11-30 (final local workflow QA)

## Current state

- Production is still served from `main` at `8a19e52`; production has not received the 2026-11-29/30 changes. Review branch: `feat/activity-guide-dev-review`. The Purchase/Pay supplier, ledger, Day book and sales/receipt voucher work is at `4fe0fcb`; the latest review commits are `6801691` (quota/waybill), `4820b72` (purchase enhancements) and `426e15c` (Cash & Bank book and docs).
- Production is served from `main`; aliases are `tally.vyomai.cloud` and `quikpack-tally.vercel.app`. The deployment promoted on 2026-11-26 was `dpl_EKhGTUpBeNguJjxgB6CanXRbbyv2`. Later doc-only pushes create a new deployment ID — check Vercel for the active one.
- Current client-review preview: `https://quikpack-tally-git-feat-activit-cd5a12-shekhar-phuyals-projects.vercel.app`, the stable branch alias for `feat/activity-guide-dev-review`. Use the stable alias; each push creates a new exact deployment URL. Preview env points to dev Firebase and has `NEXT_PUBLIC_DEMO_MODE=true` so the dashboard is fixture-first and does not depend on the shared dev Firestore read quota. Previous exact preview URL: `https://quikpack-tally-1g1wy3rpt-shekhar-phuyals-projects.vercel.app`.
- Preview SSO protection is **off temporarily** for the client demo. The preview link opens the app login directly; original scope was `prod_deployment_urls_and_all_previews`. Every preview URL on this project is reachable without a Vercel login until SSO is re-enabled.
- Demo users are dev-only. Credentials were shared separately and must not be reused in production.
- Production Firebase is `quikpack-tally-prod`; dev Firebase is `quikpack-tally-dev-787fd`.
- The demo seed script is committed but has **not** been run against production. Never run `npm run seed:demo` against production.
- Firebase Firestore rules and indexes deployed to both dev and prod on 2026-11-26. `firebase.json` no longer includes Storage rules; both projects stay on Spark with no Cloud Storage bucket.
- Vercel Development environment now has the full set of public Firebase config variables. Preview and Production were already configured.

## Dev review work (2026-11-30)

- The work in this section is committed to `feat/activity-guide-dev-review` and pushed. It is deployed only to a Vercel Preview; nothing has been deployed to production.
- The dev server is left running at `http://localhost:3000` for local review.
- Added the Activity log (`/audit`) and the in-app Guide (`/guide`). The Guide is available to every approved user.
- Activity log access is admin-only by default. Other users need the **Activity log** permission ticked in **Users**; the auditor role no longer receives it implicitly.
- Business writes, sign-ins/sign-outs, sign-in/MFA failures, PDF/waybill downloads, imports and exports are recorded as compact, append-only events. There is no edit, delete or retention cleanup path.
- `/api/data/auditLogs` is intentionally blocked; `/api/audit` is the only read endpoint. Exports exclude activity records unless an admin or activity-permitted user explicitly includes them.
- Failed sign-in/MFA events store reason codes and a hashed email prefix, with per-email and global 10-minute rate limits. No IP address or user agent is stored.
- `firestore.indexes.json` gained three `auditLogs` composite indexes for category and prefix search filters. Deploy them before relying on those filters in dev or prod.
- QA on 2026-11-30: `git diff --check`, `npm run typecheck`, `npm run lint`, `npm test` (102 tests) and `npm run build` pass. The old `demo-fallback.ts` Turbopack tracing warning is gone because fixtures are now static imports.
- Browser QA confirmed admin login, `/dashboard`, `/guide`, `/audit`, admin Activity log search/filters/details, auth-event logging, non-admin redirect away from `/audit`, mobile width with no horizontal overflow, reduced motion and forced colors. Preview checks confirmed cashier and auditor users are redirected away from `/audit` while `/guide` stays visible. Dashboard info tooltips stay inside the viewport on desktop and mobile, including right-edge controls and forced-colors mode.
- The new preview dashboard shows populated demo data: Sales today `GH₵ 1,860.00`, 4 activity events today, 3 stock alerts and 6 stock rows. All `/api/*` calls on login return `200`; the previous Firestore quota `503`s are gone.
- Preview console errors are limited to Vercel toolbar CSP report-only messages. `NEXT_PUBLIC_APP_URL` in Preview still points at an older preview URL but is not read by app code; no change is needed.
- Dev Firestore rules and the three `auditLogs` indexes were deployed on 2026-11-30; all three indexes are `READY`.
- Dev seed scripts are now read-free. `npm run seed:demo:accounting` wrote 39 records, `npm run seed:demo` upserted 372 items, 24 stock rows and 4 activity events, and the WhatsApp catalogue import wrote 50 rows with `pricesUpdated: 0`. Local dev still falls back to fixtures for 60 seconds after a quota error. The failed-attempt throttle and admin permission-save paths were not rechecked in this pass.
- The dev service-account key exposed in an earlier transcript still needs rotation by a Google Cloud admin: the available account lacks `iam.serviceAccountKeys.create/list` on the dev service account.

## Purchase → Pay supplier → ledger workflow (2026-11-30)

- Added `/purchases` with supplier/item/account options from `/api/purchases/options`. Posting a purchase writes a `PV` voucher (Debit Purchases, Credit Accounts payable) and updates stock. Pay supplier writes a `PMT` voucher (Debit supplier party, Credit Cash) through the existing `/api/vouchers` posting path.
- Voucher numbers are type-specific: `PV`, `PMT`, `RV`, `SV`, `JV`, etc. The company-level `voucherPrefix: "JV"` override no longer changes purchase/payment/receipt/sales numbers.
- Reports now support party-aware Ledger, account Ledger, **Day book — all transactions**, report options (`/api/reports/options`) and logged CSV export via `POST /api/reports/[type]`. Same-date ledger rows are ordered purchase/debit-note/sales before payment/receipt so balances read naturally.
- Waybill generation posts a guarded `SV` sales voucher once per invoice. Full payment posts an `RV` receipt voucher with a Cash/Bank choice and marks the invoice paid.
- Local browser QA used a temporary dev admin `qa.flow@quikpack.local`; it has been deleted. Browser auth/token files and downloaded QA CSVs under `.playwright-mcp/` were removed.
- Verified live in the browser on `http://localhost:3000`:
  - Everpack purchase `PV-202611-0001` of GH₵ 348.60 (10 units at GH₵ 34.86) posted successfully.
  - Cash payment `PMT-202611-0001` of GH₵ 348.60 posted successfully.
  - Everpack party ledger: purchase credit GH₵ 348.60, then payment debit GH₵ 348.60, closing balance GH₵ 0.00.
  - Purchases account ledger: debit GH₵ 348.60 for the Everpack purchase. Cash account ledger: credit GH₵ 348.60 for the payment.
  - Day book shows both vouchers with equal debit/credit lines; downloaded CSV contains `PV-202611-0001` and `PMT-202611-0001` with `34860` minor units.
  - Activity log recorded both postings and both CSV exports.
  - Sales/receipt path: waybill for `INV-202611-0001` posted `SV-202611-0001`; full cash payment posted `RV-202611-0003`, invoice became paid, and Cash ledger shows the GH₵ 23.72 debit.
  - API smoke with the QA session returned `200` for `/api/purchases/options`, `/api/vouchers`, `/api/reports/options`, party Ledger, Day book and CSV-export `POST`s.
  - Mobile width `390×844`: no horizontal overflow on `/purchases` or `/reports`; controls and CSV download remain reachable.
  - Browser console showed only React DevTools/HMR notices, one transient Firestore QUIC error and one `401` from an intentionally expired token probe; no new app errors.
- After commit `4fe0fcb`, Vercel Preview build `dpl_6EGSPa6uKA6hhqQjRS9efH5yftxX` reached `Ready`. Browser QA on the stable branch alias confirmed login without Vercel SSO, the Purchase nav item, `/purchases` options/post button, Reports Ledger → Everpack with purchase/payment and zero closing balance, and Day book rows. Console output contained only Vercel toolbar CSP notices and marketing-image preload warnings.
- QA changes above are dev Firebase data only. No production data or deployment was touched. Imported WhatsApp prices remain unconfirmed until accountant approval.

## Purchase enhancements, Cash & Bank book and quota fixes (2026-11-30)

- Posted purchases now use a dedicated `PURCHASE INVOICE` PDF. The PDF carries the company header, supplier, separate VAT/NHIL/GETFund lines, totals and the unpaid balance.
- Purchase lines can price tax exclusively or inclusively using the effective rates in **Masters → Tax rates**. The preview recalculates immediately when the mode changes.
- The Purchase page reuses the invoice-style party picker. Typing filters suppliers, and an admin can add a supplier from the picker without leaving the page.
- **All purchases** mirrors the Invoices table, adds supplier/date filters and total/paid/balance/status columns, links to AP aging and the supplier ledger, and supports partial or full payments from Cash or Bank.
- Reports gained **Cash & Bank book**, with separate Cash and Bank sections and running balances. `/reports?report=…`, `partyId` and `accountId` deep links open the requested report.
- Firestore quota mitigation now uses short reads, immediate fallback on `RESOURCE_EXHAUSTED`, short-lived demo caching, cache invalidation on writes, and fewer duplicate reads. In demo mode, writes and number allocation also fall back instead of failing the request.
- Waybill generation no longer loses the request to a quota timeout. It reuses the invoice already read by the endpoint, writes the waybill number once, and logs the download/approval compactly.
- Local browser QA on `http://localhost:3000` confirmed: purchase PDF filename `PV-DEMO-1001-purchase-invoice.pdf` and PDF text `PURCHASE INVOICE`, VAT, NHIL, GETFund and Balance; tax preview changing from `34.86 + 6.97 tax = 41.83` to inclusive `29.05 + 5.81 tax = 34.86`; supplier search and admin quick-add; partial payment `PMT-202611-0001` of GH₵ 100.00 leaving GH₵ 3,100.00; supplier/date filters clearing correctly; AP aging and supplier ledger deep links; Cash & Bank book and report deep links.
- Waybill QA: the original `invoice-demo-1001` request hit dev Firestore quota; after the fixes, browser downloads for `INV-DEMO-1002` returned `200`, filename `WB-2026-INV-DEMO-1002.pdf`, header `x-waybill-number: WB-2026-INV-DEMO-1002`, and a second click reused the same waybill number.
- Mobile QA at `390×844`: `/purchases` and `/reports?report=cash-book` had no horizontal overflow; current console error count was zero.
- Temporary QA admin `qa.verify2@quikpack.local` was deleted and `.qa-temp-user.mjs` and `.playwright-mcp/` were removed. A `QA Test Supplier` dev party may still exist because the cleanup query hit the Firestore quota; remove it manually when quota recovers. No production data was touched.

## Source-linked debit notes and credit notes (2026-11-30)

- Purchase rows now offer **Return items**. It posts a `DN` debit note linked to the original `PV`, copies source-line prices and tax, checks the remaining quantity across prior returns, debits Accounts payable, credits Purchases and input tax, and moves stock out.
- Posted invoices with a waybill offer **Credit note**. It posts a `CN` credit note linked to the original invoice, copies source-line prices and tax, checks remaining quantities, credits Accounts receivable, debits Sales and output tax, and restocks items at current Main cost.
- Purchase lists show returned amounts and balance after returns. Pay supplier is capped at total minus returns minus prior payments. Full invoice payment is capped at total minus credit notes minus prior payments.
- Party ledger, AR/AP aging and VAT / NHIL / GETFund now treat purchase returns as reductions in payables/input tax and sales returns as reductions in receivables/output tax. Generic voucher creation rejects return source fields.
- Debit note and credit note PDFs use the matching document title and show the source document number plus locked source prices.
- Pure helper tests cover proration, remaining-quantity guards, stock direction, ledger signs, aging, VAT signs and payment caps.
- Local browser QA on `http://localhost:3000` posted a partial supplier return and a full customer return through the UI. The debit note reduced the payable and moved stock out (`item-40CC` 40 → 39); the credit note reduced the receivable to zero and restocked Main. Both PDFs showed `DEBIT NOTE` / `CREDIT NOTE`, the source number and `RETURN LINES (SOURCE PRICES)`. Party ledger, AR/AP aging and VAT/NHIL/GETFund showed the expected return signs, and `390×844` had no horizontal overflow on `/purchases` or `/invoices`.
- Demo data was reset to seed values afterwards and the temporary `qa.browser@quikpack.local` admin was deleted. The earlier `QA Test Supplier` party could not be rechecked because the dev Firestore read hit `RESOURCE_EXHAUSTED`; remove it manually if it is still visible.
- Commit `1430088` was pushed without rewriting history and deployed to Preview only. Stable client link: `https://quikpack-tally-git-feat-activit-cd5a12-shekhar-phuyals-projects.vercel.app` (Git deployment `dpl_CdbVY1tB1FmjiM5fvyvqu7TWGD1V`); direct build `dpl_8Q1ePbb8HbjskGCqmPW3NjMypKPz`. Both links returned `200`, both return endpoints returned `401` without a token, and a browser smoke on the stable link confirmed login without Vercel SSO, the **Return items** action and return guidance in the Guide. Console errors were limited to Vercel toolbar CSP notices. Preview SSO remains off for the demo; production and `main` were untouched.

## Included in the release and demo

- QUIKPACK branding and marketing site.
- Five roles: admin, accountant, cashier, viewer and auditor.
- Role-aware dashboard with plain-language guidance and empty-workspace behaviour.
- 372 PDF-derived Everpack SKUs, 24 stock rows and stock movements in dev only.
- CSV import for items and parties with upsert by SKU/name.
- Everpack catalogue import, vouchers, invoices, inventory, reports, audit log and JSON/CSV export.
- Optional TOTP enrollment with a scannable QR code and manual key fallback.
- Client demo materials in `docs/CLIENT_DEMO_SCRIPT.md`, `docs/client-demo-slides.html` and `docs/CLIENT_DEMO_HANDOUT.md`.

## QA completed

- `npm run lint`, `npm run typecheck`, `npm test` (44 tests) and `npm run build` passed on 2026-11-26.
- Production route smoke on `tally.vyomai.cloud`: `/api/health`, `/login`, `/dashboard`, `/inventory`, `/reports`, `/products`, `/manifest.webmanifest` and `/sw.js` all returned `200`.
- Firestore rules compile; unauthenticated reads are denied in both Firebase projects.
- Protected endpoints and imports return `401` without a token; viewer role returns `403` for imports.
- Valid CSV imports returned `201`; re-imports updated existing records instead of duplicating them. QA records were deleted afterwards.
- Invoice PDF returned `200` and contains VAT, NHIL, GETFund and `Powered by quikpack`.
- Mobile layout at `390×844`: no horizontal overflow on dashboard, masters, inventory, reports or settings; no unnamed buttons or unlabeled fields; zero browser console errors.
- Active business documents carry `companyId=quikpack-main`. Legacy audit logs were company-path scoped without a `companyId` field; new Activity log records include `companyId`. Revisit before multi-tenant.

## Open items before client sign-off

1. Commit and push are complete at `4fe0fcb`; the Vercel Preview was redeployed and the Everpack check was repeated there.
2. Client confirms the demo in writing and lists any changes.
3. Supply real company profile, branches, fiscal period and currencies.
4. Supply and verify chart of accounts, parties, items, prices and tax categories.
5. Supply opening balances.
6. Run one real transaction cycle and confirm reports reconcile.
7. Export a full backup and retain it with the client.
8. Accountant/GRA sign-off on VAT, NHIL and GETFund treatment.
9. Decide the production MFA recovery/owner procedure.

## Blocked on credentials or confirmation

- Monitoring: needs a Sentry DSN, or approval to use structured Vercel logging only.
- Subscription checkout: needs Paystack test keys; Flutterwave optional; Stripe only after Ghana eligibility is confirmed.
- Webhook reconciliation and idempotency tests need provider test keys.
- Client-invoice payment links remain Phase 2.

## Close-out steps after the demo

1. Re-enable Vercel SSO after the demo with the original scope `prod_deployment_urls_and_all_previews` (CLI: `npx vercel project protection enable quikpack-tally --sso`, then check the scope in Vercel → Settings → Deployment Protection).
2. Rotate or delete the five demo users and replace the shared demo password.
3. Confirm production is served from `main` and the active deployment is Ready before further changes.
4. Obtain written 100% client sign-off. Do not merge to `main` or deploy live until it is received.
5. Apply the client's written change requests, then redeploy from `main`.
6. Decide the production MFA recovery/owner procedure.

## Known risks

- Production was promoted on owner instruction before written client sign-off. Written confirmation is still outstanding.
- Item names, pack sizes and prices came from a column-mangled PDF; accountant confirmation is required.
- Ghana tax rates use built-in defaults because the tax-rates collection is empty; GRA/accountant sign-off is required.
- Lost production MFA requires a Firebase-admin reset; no self-service recovery-code flow exists.
- While SSO is off, all preview URLs are reachable by anyone with the link; they hold demo data in the dev Firebase project only.

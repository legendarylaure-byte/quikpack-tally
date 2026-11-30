# Handover checklist

Last updated: 2026-11-30 (final local workflow QA)

## Current state

- Production is still served from `main` at `8a19e52`; production has not received the 2026-11-29/30 changes. Review branch: `feat/activity-guide-dev-review`, pushed to GitHub. The Purchase/Pay supplier, ledger, Day book and sales/receipt voucher work is committed at `4fe0fcb`.
- Production is served from `main`; aliases are `tally.vyomai.cloud` and `quikpack-tally.vercel.app`. The deployment promoted on 2026-11-26 was `dpl_EKhGTUpBeNguJjxgB6CanXRbbyv2`. Later doc-only pushes create a new deployment ID — check Vercel for the active one.
- Current client-review preview: `https://quikpack-tally-git-feat-activit-cd5a12-shekhar-phuyals-projects.vercel.app`, the stable branch alias for `feat/activity-guide-dev-review`. Exact deployment URL: `https://quikpack-tally-1g1wy3rpt-shekhar-phuyals-projects.vercel.app`. Preview env points to dev Firebase and has `NEXT_PUBLIC_DEMO_MODE=true` so the dashboard is fixture-first and does not depend on the shared dev Firestore read quota. Previous preview: `https://quikpack-tally-5c0v6ad88-shekhar-phuyals-projects.vercel.app`.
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

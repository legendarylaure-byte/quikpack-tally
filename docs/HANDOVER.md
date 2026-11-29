# Handover checklist

Last updated: 2026-11-29

## Current state

- Release branch: `main` at `5595bfc`. All feature branches, including `feat/dev-demo-data`, are merged into `main` and pushed to GitHub.
- Production is served from `main`; aliases are `tally.vyomai.cloud` and `quikpack-tally.vercel.app`. The deployment promoted on 2026-11-26 was `dpl_EKhGTUpBeNguJjxgB6CanXRbbyv2`. Later doc-only pushes create a new deployment ID — check Vercel for the active one.
- Demo preview: `https://quikpack-tally-gw147yfkn-shekhar-phuyals-projects.vercel.app`, built from `main` on 2026-11-26. Preview URLs change on each push and use the dev Firebase project.
- Preview SSO protection is **off temporarily** for the client demo. The preview link opens the app login directly; original scope was `prod_deployment_urls_and_all_previews`. Every preview URL on this project is reachable without a Vercel login until SSO is re-enabled.
- Demo users are dev-only. Credentials were shared separately and must not be reused in production.
- Production Firebase is `quikpack-tally-prod`; dev Firebase is `quikpack-tally-dev-787fd`.
- The demo seed script is committed but has **not** been run against production. Never run `npm run seed:demo` against production.
- Firebase Firestore rules and indexes deployed to both dev and prod on 2026-11-26. `firebase.json` no longer includes Storage rules; both projects stay on Spark with no Cloud Storage bucket.
- Vercel Development environment now has the full set of public Firebase config variables. Preview and Production were already configured.

## Local work awaiting review (2026-11-29)

- The working tree is uncommitted on `main`. Nothing in this section has been pushed, deployed or run against production.
- The dev server is left running at `http://localhost:3000` for review.
- Added the Activity log (`/audit`) and the in-app Guide (`/guide`). The Guide is available to every approved user.
- Activity log access is admin-only by default. Other users need the **Activity log** permission ticked in **Users**; the auditor role no longer receives it implicitly.
- Business writes, sign-ins/sign-outs, sign-in/MFA failures, PDF/waybill downloads, imports and exports are recorded as compact, append-only events. There is no edit, delete or retention cleanup path.
- `/api/data/auditLogs` is intentionally blocked; `/api/audit` is the only read endpoint. Exports exclude activity records unless an admin or activity-permitted user explicitly includes them.
- Failed sign-in/MFA events store reason codes and a hashed email prefix, with per-email and global 10-minute rate limits. No IP address or user agent is stored.
- `firestore.indexes.json` gained three `auditLogs` composite indexes for category and prefix search filters. Deploy them before relying on those filters in dev or prod.
- QA on 2026-11-29: `git diff --check`, `npm run typecheck`, `npm run lint`, `npm test` (98 tests) and `npm run build` pass; the build still reports the known `demo-fallback.ts` Turbopack tracing warning.
- Browser QA at `http://localhost:3000` confirmed admin Activity log access, search, category filters, expandable details, auth-event logging, non-admin redirect away from `/audit`, Guide access for admin and cashier, mobile width with no horizontal overflow, reduced motion and forced colors.
- The shared dev Firestore repeatedly returned `8 RESOURCE_EXHAUSTED`. New events written while that fallback is active appear immediately, but older records can disappear from the Activity log for about 60 seconds. The failed-attempt throttle and admin permission-save paths could not be confirmed end-to-end because those writes timed out against the same quota.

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

1. Client confirms the demo in writing and lists any changes.
2. Supply real company profile, branches, fiscal period and currencies.
3. Supply and verify chart of accounts, parties, items, prices and tax categories.
4. Supply opening balances.
5. Run one real transaction cycle and confirm reports reconcile.
6. Export a full backup and retain it with the client.
7. Accountant/GRA sign-off on VAT, NHIL and GETFund treatment.
8. Decide the production MFA recovery/owner procedure.

## Blocked on credentials or confirmation

- Monitoring: needs a Sentry DSN, or approval to use structured Vercel logging only.
- Subscription checkout: needs Paystack test keys; Flutterwave optional; Stripe only after Ghana eligibility is confirmed.
- Webhook reconciliation and idempotency tests need provider test keys.
- Client-invoice payment links remain Phase 2.

## Close-out steps after the demo

1. Re-enable Vercel SSO after the demo with the original scope `prod_deployment_urls_and_all_previews` (CLI: `npx vercel project protection enable quikpack-tally --sso`, then check the scope in Vercel → Settings → Deployment Protection).
2. Rotate or delete the five demo users and replace the shared demo password.
3. Confirm production is served from `main` and the active deployment is Ready before further changes.
4. Apply the client's written change requests, then redeploy from `main`.
5. Decide the production MFA recovery/owner procedure.

## Known risks

- Production was promoted on owner instruction before written client sign-off. Written confirmation is still outstanding.
- Item names, pack sizes and prices came from a column-mangled PDF; accountant confirmation is required.
- Ghana tax rates use built-in defaults because the tax-rates collection is empty; GRA/accountant sign-off is required.
- Lost production MFA requires a Firebase-admin reset; no self-service recovery-code flow exists.
- While SSO is off, all preview URLs are reachable by anyone with the link; they hold demo data in the dev Firebase project only.

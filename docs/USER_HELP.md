# User help

Use the **Guide** link in the app for the short version. This page is the reference copy.

## Sign in and sign out

- Use the email address and password created by your administrator.
- If MFA is enabled, open your authenticator app and enter the current six-digit code.
- Sign out with **Sign out** in the navigation.
- Failed sign-ins and failed MFA codes are recorded as reason codes with a hashed identifier. Passwords, IP addresses and browser details are never stored in the Activity log.

## Masters

Masters are the records every transaction points to. Add them once, then reuse them.

- **Accounts**: chart of accounts and opening balances.
- **Parties**: customers, suppliers or both. Invoices only accept customers or both. CSV headers: `name,type,contactPerson,phone,email,tin,currency`.
- **Items**: SKU, unit, sale price, purchase price, tax category and reorder level. CSV headers: `sku,name,unit,salePrice,purchasePrice,reorderLevel`.
- **Catalogue**: Everpack source prices. Imported prices stay unconfirmed until the accountant approves them.

CSV imports update matching SKUs or names instead of creating duplicates. Only admins and accountants can import. Each import writes one summary event to the Activity log, not one event per row.

## Daily workflow

1. Record purchases and expenses as **vouchers**. Debits must equal credits; post only when balanced.
2. Record receipts and payments against parties. Use the party autofill to avoid retyping details.
3. Move stock in or out from **Inventory**. Choose the item, location, quantity, unit cost and date.
4. Create **invoices** in GHS, USD or NPR. Confirm the exchange rate for foreign currencies, then save the draft.
5. Download the invoice **PDF** for the customer. Generate a **waybill** for delivery.
6. Use **Record full payment** when an invoice is paid. Part payments and direct paid edits are intentionally blocked.
7. Check **Reports** for trial balance, P&L, balance sheet, tax, stock, aging, ledger and day book.

Posted records are not edited silently. Corrections are made by reversing the entry, and the reversal appears in the Activity log.

## Reports and export

Reports read posted records only, so drafts do not distort your numbers. Use **Export** for a JSON or CSV backup.

- Exports are recorded in the Activity log.
- Activity log records are excluded from ordinary exports.
- Only an admin or a user with the **Activity log** permission can explicitly include activity records in an export.

## Activity log

The Activity log is an append-only record of business actions, sign-ins, sign-outs, access failures, downloads and exports.

- Admins always see it.
- Other users see it only when an admin ticks **Activity log** in **Users**.
- It is separate from the Reports permission. The auditor role does not get it by default.
- Filter by category, or search by document number or user. Use **Load older** for more records.
- Only the compact details panel can be expanded. No event can be edited, deleted or auto-expired.
- Records store capped summaries and small scalar metadata only. No line arrays, notes, passwords, IP addresses or user agents are stored.

## Roles

- Admin: users, settings, all modules and the Activity log.
- Accountant: masters, vouchers, invoices and reports.
- Cashier: invoicing and stock; masters and reports are hidden.
- Viewer: read-only dashboards, masters and reports.
- Auditor: read-only dashboards, masters, inventory and reports; Activity log only if explicitly granted.

## Accessibility

The app supports keyboard navigation, visible focus rings, a skip link, reduced motion and forced colors. The invoice and waybill PDFs use the same company details shown in the app.

## Support

Contact QUIKPACK on WhatsApp at `+233592810728`.

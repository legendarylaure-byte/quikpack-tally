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

1. Open **Purchase**, search for the supplier and items, choose whether unit prices include tax, then post the purchase. VAT, NHIL and GETFund rates are read from **Masters → Tax rates**. Purchases is debited, Accounts payable is credited, and stock moves in.
2. Open **All purchases** to filter by supplier or date, see total/returned/paid/balance/status, download the **PURCHASE INVOICE** PDF, or open AP aging and the supplier ledger.
3. Use **Pay** to post a full or partial cash or bank payment. Accounts payable is debited and Cash or Bank is credited; the balance updates.
4. Use **Return items** on a purchase for a supplier return. The debit note is linked to the original purchase, prices are copied from that purchase, only the remaining quantity can be returned, Accounts payable is reduced, and stock moves out.
5. Use **Credit note** on a posted invoice for a customer return. The credit note is linked to the original invoice, prices are copied from that invoice, only the remaining quantity can be returned, Accounts receivable is reduced, and stock moves back in at current cost. Credit notes reduce the amount collectible by Record full payment.
6. Download a debit note or credit note from **Vouchers**; the PDF title and return lines identify the source document and locked source prices.
7. Record journals and expenses as **vouchers**. Debits must equal credits; post only when balanced. Do not use generic debit/credit vouchers for returns — use the source document action.
8. Move stock in or out from **Inventory**. Choose the item, location, quantity, unit cost and date.
9. Create **invoices** in GHS, USD or NPR. Confirm the exchange rate for foreign currencies, then save the draft.
10. Download the invoice **PDF** for the customer. Generate a **waybill** for delivery; the first waybill posts the sales voucher once.
11. Use **Record full payment** when an invoice is paid. Choose Cash or Bank; the system records the payment and posts a receipt voucher.
12. Check **Reports**. **Day book — all transactions** shows purchases, sales, payments and invoices together; **Cash & Bank book** shows cash and bank movements with running balances; **Ledger** can filter by account or party and download CSV.

Posted records are not edited silently. Corrections are made by reversing the entry, and the reversal appears in the Activity log.

## Reports and export

Reports read posted records only, so drafts do not distort your numbers. Use **Download CSV** on the report on screen, or **Export** in Settings for a JSON or CSV backup.

- Ledger can filter by **Account** (Cash, Purchases, Accounts payable, Accounts receivable) or by **Party** (for example Everpack).
- The party ledger shows the purchase as a credit, the cash payment as a debit, and a running balance.
- **Cash & Bank book** reports cash and bank movements in separate sections with a running balance and opening balances.
- Day book — all transactions is the single list to verify purchases, sales, payments and invoices.
- VAT / NHIL / GETFund nets source-linked returns against the original output and input tax.
- Exports and report downloads are recorded in the Activity log.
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

The app supports keyboard navigation, visible focus rings, a skip link, reduced motion and forced colors. The invoice, Purchase Invoice, debit note, credit note and waybill PDFs use the same company details shown in the app.

## Support

Contact QUIKPACK on WhatsApp at `+233592810728`.

# Accounting Rules & Module Guide

## Key Accounting Rules

### 1. Items Can Only Be Edited in Masters
- Items are created/edited **only** in **Masters > Item Catalogue**
- Transaction screens (Purchase/Invoice) only allow **selection** or **quick-add** of new items
- Inline editing of items is **not permitted** in transaction screens
- Quick-add creates new items but does not edit existing ones

### 2. Stock Adjustments Don't Create Accounting Entries
- Manual stock movements (via Inventory page) are **physical adjustments only**
- They do **not** create accounting vouchers
- Use **Purchase vouchers** for stock-in (creates payable + stock value)
- Use **Sales vouchers** for stock-out (creates receivable + COGS)
- Manual adjustments should be documented with a reference note

### 3. Payments Create Payment Vouchers
- Every payment (Pay supplier / Pay invoice) creates a corresponding **Payment voucher**
- Payment vouchers reduce the corresponding payable/receivable
- Payment vouchers are linked to the original purchase/invoice

### 4. Periods Can Be Closed
- Once a period is closed, no vouchers can be posted to that period
- Closed periods prevent backdated entries
- Period closing is done from Settings

### 5. Reversed Vouchers Keep Their Number
- Reversed vouchers retain their original number
- Status changes to "reversed"
- A balancing reversal entry is created automatically

### 6. Double-Entry Bookkeeping
- All vouchers enforce debits = credits
- Trial balance always reconciles
- No single-sided entries are permitted

### 7. Party Balances
- AR (Accounts Receivable) computed from Sales invoices minus receipts
- AP (Accounts Payable) computed from Purchase vouchers minus supplier payments
- A party can be both customer and supplier; its receivable and payable stay separate. Customer receipts and credit notes never reduce a supplier payable.
- Per-party ledger available via Reports > Party ledger
- Ledger opens on a Sundry Debtors / Sundry Creditors balance list (as-of date); choose a party or account for its running ledger
- "Include zero balances" lists parties with nothing outstanding; it is off by default. A zero-balance "both" party appears once, not twice.
- Party balances are also available as the "Party balances" report and in AR/AP Aging

### 7a. Tax-Inclusive Pricing
- Purchase and invoice entry can be **Tax exclusive** (tax added on top) or **Tax inclusive** (unit price already contains VAT, NHIL and GETFund)
- Inclusive documents store `Subtotal (excl. tax) + Tax = Total`, and each line amount is the gross (tax-inclusive) amount
- The invoice screen and PDF label the amount column "Amount (incl. tax)" when pricing is inclusive
- Returns value stock at the item cost (stock record, then item purchase price); the tax-inclusive selling price is never used as cost

### 8. Stock Valuation
- Stock value computed using FIFO or Weighted Average
- COGS computed on sales using configured method
- Stock valuation report available in Reports

## Module Connectivity Map

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Masters   │────▶│  Purchase   │────▶│  Vouchers   │
│ (Items,     │     │  (Create    │     │  (Posted    │
│  Parties,   │     │   purchase  │     │   purchase  │
│  Accounts)  │     │   voucher)  │     │   voucher)  │
└─────────────┘     └─────────────┘     └──────┬──────┘
                                               │
                    ┌─────────────┐            │
                    │  Inventory  │◀───────────┘
                    │  (Stock in  │
                    │   movement) │
                    └─────────────┘
                                               │
                    ┌─────────────┐            │
                    │   Invoice   │────▶│  Vouchers   │
                    │  (Create    │     │  (Posted    │
                    │   sales     │     │   sales     │
                    │   invoice)  │     │   voucher)  │
                    └─────────────┘     └──────┬──────┘
                                               │
                    ┌─────────────┐            │
                    │  Inventory  │◀───────────┘
                    │  (Stock out │
                    │   movement) │
                    └─────────────┘
                                               │
                    ┌─────────────┐            │
                    │   Payment   │────▶│  Vouchers   │
                    │  (Pay       │     │  (Payment   │
                    │   supplier/ │     │   voucher)  │
                    │   customer) │     │             │
                    └─────────────┘     └─────────────┘
                                               │
                    ┌─────────────┐            │
                    │   Reports   │◀───────────┘
                    │  (Trial     │
                    │   balance,  │
                    │   P&L, BS)  │
                    └─────────────┘
```

## Voucher Types & Their Effects

| Voucher Type | Creates Stock Movement | Creates AR/AP | Creates Tax Entry |
|---|---|---|---|
| Purchase | Stock in | AP (payable) | Input tax |
| Sales | Stock out | AR (receivable) | Output tax |
| Payment | No | Reduces AP/AR | No |
| Receipt | No | Reduces AR | No |
| Journal | Optional | Optional | Optional |
| Credit Note | Stock in (return) | Reduces AR | Reverses output tax |
| Debit Note | Stock out (return) | Reduces AP | Reverses input tax |
| Contra | No | No | No |
| Expense | No | No | No |

## Stock Movement Rules

1. **Stock-in** happens when:
   - Purchase voucher is posted
   - Sales return (credit note) is posted
   - Manual stock adjustment (type "in")

2. **Stock-out** happens when:
   - Sales voucher/invoice is posted
   - Purchase return (debit note) is posted
   - Manual stock adjustment (type "out")

3. **Stock valuation** uses the configured method (FIFO or Weighted Average)
4. **Stock card** explains an item's movement: opening + purchases in − sales out ± returns and adjustments = closing, in quantity and value at recorded cost. The movement reference prefix decides the type (PV purchase, SV sale, CN credit note, DN debit note; anything else is an adjustment).

4. **Reorder alerts** trigger when quantity ≤ reorder level

## Report Types

| Report | Filter Type | Description |
|---|---|---|
| Day Book | Date range | All vouchers in date range |
| Trial Balance | As-of date | Account balances as of date |
| Profit & Loss | Date range | Income/expense in period |
| Balance Sheet | As-of date | Assets/liabilities/equity snapshot |
| VAT Summary | Date range | VAT collected/paid in period |
| AR Aging | As-of date | Customer receivables aging |
| AP Aging | As-of date | Supplier payables aging |
| Stock Valuation | As-of date | Stock value by item |
| Party Ledger | Date range | Per-party transaction history |

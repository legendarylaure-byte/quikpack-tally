# Client demo test script

Use the **admin** or **accountant** demo login. Cashier cannot see Reports by default, and viewer/auditor cannot post.

1. Open **Purchase**. Type part of a supplier name to confirm the picker filters as you type. An admin can also choose **＋ New supplier…** and add one from this screen.
2. Choose an item and quantity. Compare the preview with **Price mode** set to **Tax exclusive** and **Tax inclusive**; VAT, NHIL and GETFund come from **Masters → Tax rates**.
3. Post the purchase with tax-exclusive prices. Copy the purchase number from the success message.
4. Open **All purchases**. Filter by the supplier and date, then confirm the row shows the total, paid amount, balance and status.
5. Click **Purchase PDF** on the posted row. Confirm the PDF title is **PURCHASE INVOICE**, the tax lines are separate, and the balance is shown.
6. Click **Pay**, enter part of the balance, choose **Cash**, then post. Confirm the row becomes **Partially paid** and the balance drops by that amount.
7. Use **AP aging** and **Supplier ledger** in Actions. Confirm the unpaid amount is aged and the ledger shows the purchase credit and payment debit with a running balance.
8. Open **Reports → Cash & Bank book**. Confirm the payment appears in the Cash section and that each section has its own running balance.
9. Open **Day book — all transactions**. Confirm the purchase voucher, supplier payment, invoice and sales/receipt records are listed. Use **Download CSV** and find the download in the Activity log.
10. Open **Invoices** and click **Waybill** on an unsent invoice. Confirm the PDF downloads, the invoice becomes sent, and the sales voucher is not posted twice on a second click.
11. Use **Record full payment** on an invoice, choose **Bank**, and confirm the receipt voucher and paid status.
12. Open **Activity log**. Confirm the purchase posting, payment, PDF, waybill and CSV export are recorded.
13. On an already waybilled invoice, click **Credit note**, return part of one line, and confirm the customer balance falls, stock returns to Main, and the invoice PDF/Voucher list shows a `CN` credit note with source prices.
14. On a posted purchase, click **Return items**, return part of one line, and confirm the supplier balance falls, stock moves out, and the voucher PDF title is **DEBIT NOTE**.
15. Reopen **VAT / NHIL / GETFund**, Party Ledger and AR/AP aging. Confirm the sales return reduces output tax/receivable and the purchase return reduces input tax/payable.

Imported WhatsApp catalogue prices remain unconfirmed until the accountant approves them; they are not used as posted accounting values in this script.

# Client demo test script

Use the **admin** or **accountant** demo login. Cashier cannot see Reports by default, and viewer/auditor cannot post.

1. Open **Purchase**.
2. Confirm **Everpack** is the supplier, choose an item, enter quantity and unit cost, then select **Post purchase**.
3. Copy the purchase number from the success message.
4. In **Pay supplier**, enter the purchase amount and select **Pay Everpack**.
5. Open **Reports → Ledger**.
6. Select **Everpack** as the party. Confirm the purchase and the cash payment appear with a running balance of zero after both are posted.
7. Clear the party filter, then select the **Purchases** account. Confirm the purchase debit matches the purchase amount.
8. Select the **Cash** account. Confirm the cash payment credit appears.
9. Open **Day book — all transactions**. Confirm the purchase, the supplier payment and the sales/invoice records are all listed.
10. Use **Download CSV** on each ledger and the day book. Downloads appear in the Activity log.

Imported WhatsApp catalogue prices remain unconfirmed until the accountant approves them; they are not used as posted accounting values in this script.

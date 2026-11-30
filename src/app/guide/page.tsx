"use client";

import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { SignOutButton } from "@/components/sign-out-button";
import { UiIcon, type UiIconName } from "@/components/ui/icon";

type Step = {
  number: string;
  title: string;
  icon: UiIconName;
  body: string;
  bullets: string[];
  href?: string;
};

const STEPS: Step[] = [
  {
    number: "01",
    title: "Set up your masters",
    icon: "box",
    body: "Masters are the records every transaction points to. Add them once, then reuse them.",
    bullets: [
      "Accounts: cash, bank, sales, purchases, expenses and control accounts.",
      "Parties: choose Customer, Supplier or Both. Invoices only accept customers or both.",
      "Items: SKU, unit, sale price, purchase price, tax category and reorder level.",
    ],
    href: "/masters",
  },
  {
    number: "02",
    title: "Post a purchase",
    icon: "receipt",
    body: "Use Purchase for supplier stock. Prices can include or exclude tax, and the posted voucher gets a Purchase Invoice PDF.",
    bullets: [
      "Search for a supplier; admins can add a new one from the picker.",
      "Choose tax-exclusive or tax-inclusive prices. VAT, NHIL and GETFund come from Masters → Tax rates.",
      "Purchases is debited and Accounts payable is credited; stock moves in automatically.",
      "Use Return items for a supplier return: the debit note is linked to this purchase and prices are locked to the original lines.",
      "Use Vouchers for journals and expenses. Corrections are made by reversing the voucher.",
    ],
    href: "/purchases",
  },
  {
    number: "03",
    title: "Pay a supplier",
    icon: "check",
    body: "Use All purchases to find the posted voucher, download its PDF, or pay it in full or in part.",
    bullets: [
      "Filter by supplier or date; the list shows total, paid, balance and status.",
      "Use Pay for a partial or full payment from Cash or Bank; the balance updates.",
      "Returned amounts appear in the Returned column and reduce the balance; Pay cannot collect more than the balance after returns.",
      "Actions open AP aging or the supplier ledger. Purchases is debited and Accounts payable is credited at posting.",
    ],
    href: "/purchases",
  },
  {
    number: "04",
    title: "Move stock",
    icon: "box",
    body: "Inventory adjustments keep quantity and average cost accurate.",
    bullets: [
      "Choose Stock in for purchases or returns, Stock out for sales or usage.",
      "Enter item, location, quantity, unit cost and date.",
      "Low-stock alerts appear on the dashboard when a reorder level is reached.",
    ],
    href: "/inventory",
  },
  {
    number: "05",
    title: "Create a sales invoice",
    icon: "invoice",
    body: "Invoices are client-branded and can be issued in GHS, USD or NPR.",
    bullets: [
      "Pick an active customer from the customer picker.",
      "Add lines with description, quantity, unit price and tax category.",
      "Confirm the exchange rate for foreign currencies, then save the draft.",
      "For customer returns, use Credit note on the posted invoice after the waybill. Prices are copied from the invoice and stock returns to Main.",
    ],
    href: "/invoices",
  },
  {
    number: "06",
    title: "Send PDF or waybill",
    icon: "download",
    body: "Download the invoice PDF for the customer. Generate a waybill for delivery.",
    bullets: [
      "The PDF includes your company details, tax information and totals.",
      "A waybill is approved by an admin or accountant and sets a draft invoice to sent.",
      "The first waybill posts the sales voucher once, so the invoice is not double-counted.",
      "Each download is recorded in the Activity log.",
    ],
    href: "/invoices",
  },
  {
    number: "07",
    title: "Record full payment",
    icon: "check",
    body: "Use Record full payment instead of editing an invoice status directly.",
    bullets: [
      "Choose Cash or Bank; the system creates a payment record and receipt voucher together.",
      "Part payments and direct paid edits are intentionally blocked.",
      "A credit note reduces the collectible amount first; a fully returned invoice cannot be marked paid.",
      "One invoice.pay_full activity event is written for the whole action.",
    ],
    href: "/invoices",
  },
  {
    number: "08",
    title: "Check reports",
    icon: "chart",
    body: "Reports read posted records only, so drafts do not distort your numbers.",
    bullets: [
      "Open Day book — all transactions for purchases, sales, payments and invoices in one list.",
      "In Ledger, choose an account such as Cash or Purchases, or a party such as Everpack.",
      "Cash & Bank book shows separate cash and bank movements with running balances; VAT / NHIL / GETFund nets source-linked returns.",
      "Use Download CSV for the exact report on screen. Downloads are logged.",
    ],
    href: "/reports",
  },
  {
    number: "09",
    title: "Who sees the Activity log",
    icon: "shield",
    body: "The Activity log is restricted. It is not part of the normal Reports permission.",
    bullets: [
      "Admins always see it.",
      "Other users see it only when an admin ticks Activity log in Users.",
      "The log is append-only: no edit, delete or automatic retention cleanup.",
    ],
    href: "/admin/users",
  },
];

function GuideContent() {
  return (
    <AppShell
      title="How to use Tally"
      subtitle="Practical data-entry steps for daily work."
      actions={<SignOutButton />}
    >
      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wide text-brand-600 uppercase">Quick start</p>
            <h2 className="ui-title mt-2 text-2xl">From master data to a paid invoice</h2>
            <p className="mt-2 max-w-2xl text-sm text-navy/65">
              Follow these steps in order. Each card links to the exact screen you need. Your role controls which links you can open.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-xs font-bold text-brand-800">
            <UiIcon name="support" />
            Need help? Ask your admin
          </span>
        </div>

        <ol className="mt-6 grid gap-4 lg:grid-cols-2">
          {STEPS.map((step) => (
            <li key={step.number} className="ui-card rounded-2xl p-5">
              <div className="flex items-start gap-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white">
                  <UiIcon name={step.icon} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-brand-600">{step.number}</span>
                    <h3 className="text-base font-bold text-brand-900">{step.title}</h3>
                  </div>
                  <p className="mt-1 text-sm text-navy/65">{step.body}</p>
                  <ul className="mt-3 space-y-1.5 text-sm text-navy/70">
                    {step.bullets.map((bullet) => (
                      <li key={bullet} className="flex gap-2">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                  {step.href ? (
                    <Link
                      href={step.href}
                      className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-brand-800 hover:underline"
                    >
                      Open {step.href === "/admin/users" ? "Users" : step.href.replace("/", "")}
                      <UiIcon name="arrow-right" />
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </AppShell>
  );
}

export default function GuidePage() {
  return (
    <AuthGuard>
      <GuideContent />
    </AuthGuard>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { COMPANY, SUPPORT } from "@/lib/constants";
import { MARKETING_ASSETS } from "@/lib/marketing";
import type { FeatureKey } from "@/lib/permissions";
import { useAuth } from "./auth-provider";
import { UiIcon, type UiIconName } from "./ui/icon";

interface AppShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  actions?: ReactNode;
}

interface NavLink {
  href: string;
  label: string;
  icon: UiIconName;
  feature?: FeatureKey;
  admin?: true;
}

const LINKS: NavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/masters", label: "Masters", icon: "box", feature: "masters" },
  { href: "/vouchers", label: "Vouchers", icon: "receipt", feature: "vouchers" },
  { href: "/purchases", label: "Purchase", icon: "receipt", feature: "vouchers" },
  { href: "/inventory", label: "Inventory", icon: "box", feature: "inventory" },
  { href: "/invoices", label: "Invoices", icon: "invoice", feature: "invoicing" },
  { href: "/reports", label: "Reports", icon: "chart", feature: "reports" },
  { href: "/audit", label: "Activity log", icon: "shield", feature: "audit" },
  { href: "/guide", label: "Guide", icon: "support" },
  { href: "/settings", label: "Settings", icon: "settings", feature: "settings" },
  { href: "/subscription", label: "Plan", icon: "spark", feature: "settings" },
  { href: "/admin/users", label: "Users", icon: "users", admin: true },
];

export function AppShell({ title, subtitle, children, actions }: AppShellProps) {
  const { isAdmin, can, role } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");

  const visibleLinks = useMemo(
    () =>
      LINKS.filter((link) =>
        link.admin ? isAdmin : link.feature ? can(link.feature) : true,
      ),
    [isAdmin, can],
  );

  const filteredLinks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? visibleLinks.filter((link) => link.label.toLowerCase().includes(needle))
      : visibleLinks;
  }, [visibleLinks, query]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      } else if (event.key === "Escape") {
        setCommandOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const readOnlyRole = role === "viewer" || role === "auditor";
  const quickCreate = readOnlyRole
    ? undefined
    : visibleLinks.find((link) =>
        ["/vouchers", "/invoices", "/masters", "/inventory"].includes(link.href),
      );

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-[60] focus:rounded-xl focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white"
      >
        Skip to content
      </a>
      <header className="app-header">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Link href="/dashboard" className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={MARKETING_ASSETS.logo} alt="" className="size-9 rounded-lg object-contain" />
            <div>
              <p className="text-base leading-none font-extrabold text-navy">
                quikpack
              </p>
              <p className="mt-1 text-[9px] tracking-[0.18em] text-navy/50 uppercase">
                Tally System
              </p>
            </div>
          </Link>

          <nav aria-label="Main navigation" className="flex max-w-full items-center gap-1 overflow-x-auto">
            {visibleLinks.map((link) => {
              const active =
                pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  title={`Open ${link.label}`}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-brand/12 text-brand-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
                      : "text-navy hover:bg-brand/10"
                  }`}
                >
                  <UiIcon name={link.icon} className="size-3.5" />
                  {link.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title="Search pages (Ctrl/Cmd + K)"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-navy/15 px-3 py-1.5 text-xs font-semibold text-navy transition hover:border-brand hover:bg-brand/5"
            >
              <UiIcon name="search" className="size-3.5" />
              Search
            </button>
            <a
              href={SUPPORT.whatsappUrl}
              title="Contact support on WhatsApp"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-navy/15 px-3 py-1.5 text-xs font-semibold text-navy transition hover:border-brand hover:bg-brand/5"
            >
              <UiIcon name="support" className="size-3.5" />
              Support
            </a>
            {actions}
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 scroll-mt-24 px-6 py-10">
        <div key={pathname} className="ui-enter">
          <span className="ui-eyebrow">
            <UiIcon name="spark" className="size-3.5" />
            Workspace
          </span>
          <h1 className="ui-title mt-2 text-3xl font-extrabold">{title}</h1>
          <p className="mt-2 text-sm text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>

      <footer className="border-t border-navy/10">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-6 text-xs text-navy/55">
          <span>
            {COMPANY.legalName} · Reg {COMPANY.registrationNumber} · TIN{" "}
            {COMPANY.tin}
          </span>
          <span className="ml-auto">
            Crafted in Kathmandu · Deployed Globally{" "}
            <a
              href="https://www.vyomai.cloud/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="VYOMAICLOUD website (opens in a new tab)"
              className="font-semibold text-navy/70 underline-offset-2 transition hover:text-navy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              @VYOMAICLOUD
            </a>
          </span>
        </div>
      </footer>

      {quickCreate ? (
        <Link
          href={quickCreate.href}
          title={`Go to ${quickCreate.label}`}
          className="no-print brand-gradient fixed right-5 bottom-5 z-30 flex size-14 items-center justify-center rounded-full text-white shadow-[0_16px_36px_rgba(6,49,38,0.3)] transition hover:-translate-y-0.5"
          aria-label={`Quick create in ${quickCreate.label}`}
        >
          <UiIcon name="plus" className="size-6" />
        </Link>
      ) : null}

      {commandOpen ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-start justify-center bg-navy/40 p-4 pt-20"
          role="presentation"
          onClick={() => setCommandOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command bar"
            className="glass-panel w-full max-w-lg p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-3 rounded-xl border border-navy/15 bg-white/70 px-4">
              <UiIcon name="search" className="size-4 text-brand-600" />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search pages…"
                aria-label="Search pages"
                className="w-full bg-transparent py-3 text-sm text-navy outline-none placeholder:text-muted"
              />
            </div>
            <div className="mt-3 max-h-80 overflow-y-auto">
              {filteredLinks.length === 0 ? (
                <p className="p-3 text-sm text-muted">No matching pages.</p>
              ) : (
                filteredLinks.map((link) => (
                  <button
                    key={link.href}
                    type="button"
                    onClick={() => {
                      setCommandOpen(false);
                      setQuery("");
                      router.push(link.href);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold text-navy transition hover:bg-brand/10"
                  >
                    <UiIcon name={link.icon} className="size-4 text-brand-600" />
                    {link.label}
                    <UiIcon name="arrow-right" className="ms-auto size-3.5 text-muted" />
                  </button>
                ))
              )}
            </div>
            <p className="mt-2 px-1 text-xs text-muted">Press Esc to close</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

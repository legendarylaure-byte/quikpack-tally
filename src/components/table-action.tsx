"use client";

import { useId, type ReactNode } from "react";

export type TableActionIcon =
  | "download"
  | "waybill"
  | "payment"
  | "void"
  | "file"
  | "return";

const ICONS: Record<TableActionIcon, ReactNode> = {
  download: (
    <>
      <path d="M12 3v12" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4 20h16" />
    </>
  ),
  waybill: (
    <>
      <path d="M3 7h11v10H3z" />
      <path d="M14 10h4l3 3v4h-7z" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17.5" cy="18" r="2" />
    </>
  ),
  payment: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 2.5 2.5L16 9" />
    </>
  ),
  void: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m6 6 12 12" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
      <path d="M9 12h6M9 16h6" />
    </>
  ),
  return: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-2" />
    </>
  ),
};

const TONES = {
  brand: "text-brand hover:bg-brand/10",
  info: "text-info hover:bg-info/10",
  error: "text-error hover:bg-error/10",
  neutral: "text-navy/70 hover:bg-navy/5",
} as const;

interface TableActionProps {
  label: string;
  tip: string;
  icon: TableActionIcon;
  onClick: () => void;
  disabled?: boolean;
  tone?: keyof typeof TONES;
}

export function TableAction({
  label,
  tip,
  icon,
  onClick,
  disabled = false,
  tone = "brand",
}: TableActionProps) {
  const tooltipId = useId();

  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        title={tip}
        aria-label={label}
        aria-describedby={tooltipId}
        disabled={disabled}
        onClick={onClick}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${TONES[tone]}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {ICONS[icon]}
        </svg>
        <span>{label}</span>
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-30 mt-2 hidden w-60 rounded-lg bg-navy px-3 py-2 text-left text-xs font-normal leading-snug text-white shadow-lg motion-safe:transition-opacity sm:block sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
      >
        {tip}
      </span>
    </span>
  );
}

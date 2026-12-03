"use client";

import { useState } from "react";

export function InfoTooltip({ text, label = "More information" }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onBlur={() => setOpen(false)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-navy/10 text-[10px] font-black leading-none text-navy/55 hover:bg-brand/15 hover:text-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
      >
        i
      </button>
      {open ? (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-40 mb-2 w-56 -translate-x-1/2 rounded-xl border border-navy/10 bg-white px-3 py-2 text-left text-[11px] font-medium normal-case leading-relaxed tracking-normal text-navy/75 shadow-lg"
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}

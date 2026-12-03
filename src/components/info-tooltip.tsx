"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Coords = { top: number; left: number; placement: "top" | "bottom" };

export function InfoTooltip({ text, label = "More information" }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const updatePosition = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = 224; // w-56
    const margin = 8;
    const estimatedHeight = 72;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: "top" | "bottom" = spaceBelow < estimatedHeight + margin && rect.top > spaceBelow ? "top" : "bottom";
    const left = Math.min(
      Math.max(margin, rect.left + rect.width / 2 - width / 2),
      window.innerWidth - width - margin,
    );
    const top = placement === "bottom" ? rect.bottom + margin : rect.top - margin;
    setCoords({ top, left, placement });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const close = () => setOpen(false);
    const reposition = () => updatePosition();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", reposition);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open, updatePosition]);

  return (
    <span className="inline-flex">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onBlur={() => setOpen(false)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-navy/10 text-[10px] font-black leading-none text-navy/55 hover:bg-brand/15 hover:text-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
      >
        i
      </button>
      {open && coords ? (
        <span
          role="tooltip"
          style={{
            position: "fixed",
            top: coords.placement === "bottom" ? coords.top : undefined,
            bottom: coords.placement === "top" ? window.innerHeight - coords.top : undefined,
            left: coords.left,
            width: 224,
          }}
          className="z-[70] rounded-xl border border-navy/10 bg-white px-3 py-2 text-left text-[11px] font-medium normal-case leading-relaxed tracking-normal text-navy/75 shadow-lg"
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}

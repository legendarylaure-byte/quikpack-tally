"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { DashboardTip } from "@/lib/dashboard-copy";

interface InfoPopoverProps {
  tipKey: string;
  tips: Record<string, DashboardTip>;
  label?: string;
}

export function InfoPopover({ tipKey, tips, label }: InfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"bottom" | "top">("bottom");
  const [shift, setShift] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const id = useId();
  const tip = tips[tipKey];

  useEffect(() => {
    if (!open || !buttonRef.current || !panelRef.current) {
      return;
    }
    const button = buttonRef.current.getBoundingClientRect();
    const panel = panelRef.current.getBoundingClientRect();
    const margin = 16;
    const below = window.innerHeight - button.bottom - margin;
    const above = button.top - margin;

    setPlacement(panel.height > below && above > below ? "top" : "bottom");
    if (window.matchMedia("(max-width: 640px)").matches) {
      setShift(0);
    } else if (panel.left < margin) {
      setShift(margin - panel.left);
    } else if (panel.right > window.innerWidth - margin) {
      setShift(window.innerWidth - margin - panel.right);
    } else {
      setShift(0);
    }
  }, [open]);

  if (!tip) {
    return null;
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <span
      className="mk-info-tip"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={buttonRef}
        type="button"
        className="mk-info-button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label ?? `Explain ${tip.title}`}
        onClick={() => setOpen((value) => !value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      >
        i
      </button>
      {open ? (
        <span
          ref={panelRef}
          className="mk-tip-panel"
          data-placement={placement}
          style={shift ? { translate: `${shift}px 0` } : undefined}
          role="tooltip"
          id={id}
        >
          <span className="mk-tip-panel__head">
            <strong>{tip.title}</strong>
          </span>
          <span className="mk-tip-panel__meaning">{tip.meaning}</span>
          <span className="mk-tip-row">
            <b>How it is calculated</b>
            <span>{tip.calculation}</span>
          </span>
          <span className="mk-tip-row">
            <b>Data source</b>
            <span>{tip.source}</span>
          </span>
          <span className="mk-tip-row">
            <b>What to do</b>
            <span>{tip.action}</span>
          </span>
          <span className="mk-tip-row">
            <b>Who can help</b>
            <span>{tip.contact}</span>
          </span>
        </span>
      ) : null}
    </span>
  );
}

"use client";

import { useEffect, useState } from "react";
import { calcResultText, evaluateExpression } from "@/lib/calc";

const keys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "C", "+", "⌫", "(", ")", "="];

export function PriceCalculator({
  value,
  onApply,
  label = "unit price",
  quantity,
}: {
  value: string;
  onApply: (value: string) => void;
  label?: string;
  quantity?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"keypad" | "divide">("keypad");
  const [expression, setExpression] = useState("");
  const [total, setTotal] = useState("");
  const [divisor, setDivisor] = useState("");

  const result =
    mode === "keypad"
      ? evaluateExpression(expression)
      : (() => {
          const amount = Number(total);
          const count = Number(divisor);
          return Number.isFinite(amount) && Number.isFinite(count) && count > 0
            ? amount / count
            : null;
        })();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
      if (event.key !== "Enter") {
        return;
      }
      event.preventDefault();
      if (result === null || result < 0) {
        return;
      }
      onApply(calcResultText(result));
      setOpen(false);
      setExpression("");
      setTotal("");
      setDivisor("");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onApply, open, result]);

  function seedFromLine() {
    const count = Number(quantity);
    if (!Number.isFinite(count) || count <= 0) {
      return;
    }
    setDivisor(String(count));
    const unit = Number(value);
    if (Number.isFinite(unit) && unit > 0) {
      setTotal(calcResultText(unit * count));
    }
  }

  function press(key: string) {
    if (key === "C") {
      setExpression("");
      return;
    }
    if (key === "⌫") {
      setExpression((current) => current.slice(0, -1));
      return;
    }
    if (key === "=") {
      const next = evaluateExpression(expression);
      if (next !== null) {
        setExpression(calcResultText(next));
      }
      return;
    }
    setExpression((current) => current + key);
  }

  function apply() {
    if (result === null || result < 0) {
      return;
    }
    onApply(calcResultText(result));
    setOpen(false);
    setExpression("");
    setTotal("");
    setDivisor("");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (!open) {
            seedFromLine();
          }
          setOpen((current) => !current);
        }}
        aria-label={`Open calculator for ${label}`}
        aria-expanded={open}
        className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md bg-navy/5 text-navy/55 hover:bg-brand/15 hover:text-brand"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.8" strokeLinecap="round">
          <rect x="4" y="2.5" width="12" height="15" rx="2.5" />
          <path d="M7 6.5h6M7 10h.01M10 10h.01M13 10h.01M7 13h.01M10 13h.01M13 13v0" />
        </svg>
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-30 mt-1 w-60 rounded-2xl border border-navy/15 bg-white p-3 shadow-xl">
          <div className="flex gap-1 rounded-lg bg-navy/5 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode("keypad")}
              className={`flex-1 rounded-md px-2 py-1 ${mode === "keypad" ? "bg-white text-navy shadow-sm" : "text-navy/55"}`}
            >
              Keypad
            </button>
            <button
              type="button"
              onClick={() => setMode("divide")}
              className={`flex-1 rounded-md px-2 py-1 ${mode === "divide" ? "bg-white text-navy shadow-sm" : "text-navy/55"}`}
            >
              Amount ÷ Qty
            </button>
          </div>

          {mode === "keypad" ? (
            <>
              <p className="mt-2 min-h-8 break-all rounded-lg bg-navy/5 px-2 py-1.5 text-right text-sm text-navy">
                {expression || value || "0"}
              </p>
              <div className="mt-2 grid grid-cols-4 gap-1">
                {keys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => press(key)}
                    className={`rounded-lg py-2 text-sm font-bold ${
                      key === "="
                        ? "bg-brand text-white"
                        : key === "C" || key === "⌫"
                          ? "bg-error/10 text-error"
                          : "bg-navy/5 text-navy hover:bg-navy/10"
                    }`}
                  >
                    {key === "−" ? "−" : key}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-2 space-y-2">
              <label className="block text-xs font-semibold text-navy">
                Total amount
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={total}
                  onChange={(event) => setTotal(event.target.value)}
                  className="ui-input mt-1 w-full rounded-lg px-2 py-1.5 text-sm"
                  placeholder="e.g. 1200"
                />
              </label>
              <label className="block text-xs font-semibold text-navy">
                Quantity / pieces
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={divisor}
                  onChange={(event) => setDivisor(event.target.value)}
                  className="ui-input mt-1 w-full rounded-lg px-2 py-1.5 text-sm"
                  placeholder="e.g. 10"
                />
              </label>
            </div>
          )}

          <p className="mt-2 text-right text-sm font-black text-navy">
            {result === null ? "—" : calcResultText(result)}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={apply}
              disabled={result === null || result < 0}
              className="brand-gradient flex-1 rounded-lg px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              Use price
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-navy/15 px-3 py-2 text-xs font-bold text-navy"
            >
              Cancel
            </button>
          </div>
          <p className="mt-1 text-center text-[10px] text-navy/45">Press Enter to apply</p>
        </div>
      ) : null}
    </>
  );
}

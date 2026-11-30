"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import type { InvoicePartyOption } from "@/lib/invoice-options";
import { filterInvoiceParties } from "@/lib/party-search";

const inputClass =
  "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm";

interface PartyPickerProps {
  label: string;
  value: string;
  parties: InvoicePartyOption[];
  onSelect: (party: InvoicePartyOption) => void;
  onTextChange?: (value: string) => void;
  onQuickAdd?: (name: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  placeholder?: string;
  quickAddLabel?: string;
  emptyLabel?: string;
  required?: boolean;
}

function summary(party: InvoicePartyOption): string {
  return [party.phone, party.tin ? `TIN ${party.tin}` : "", party.email]
    .filter(Boolean)
    .join(" · ");
}

export function PartyPicker({
  label,
  value,
  parties,
  onSelect,
  onTextChange,
  onQuickAdd,
  onClear,
  clearLabel = "Clear",
  placeholder = "Search customers…",
  quickAddLabel = "＋ New customer…",
  emptyLabel = "No customers found.",
  required,
}: PartyPickerProps) {
  const listId = useId();
  const [queryState, setQueryState] = useState({ source: value, query: value });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  if (queryState.source !== value) {
    setQueryState({ source: value, query: value });
  }
  const query = queryState.source === value ? queryState.query : value;

  function setQuery(next: string) {
    setQueryState({ source: value, query: next });
  }

  const filtered = useMemo(
    () => filterInvoiceParties(parties, query).slice(0, 50),
    [parties, query],
  );
  const canQuickAdd = Boolean(onQuickAdd);
  const quickAddOffset = canQuickAdd ? 1 : 0;
  const optionCount = filtered.length + quickAddOffset;
  const quickAddName = query.trim();

  function choose(party: InvoicePartyOption) {
    onTextChange?.(party.name);
    onSelect(party);
    setQuery(party.name);
    setOpen(false);
    setActive(-1);
  }

  function quickAdd() {
    if (!onQuickAdd) {
      return;
    }
    onQuickAdd(quickAddName);
    setOpen(false);
    setActive(-1);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
      } else {
        setActive((current) =>
          optionCount === 0 ? -1 : (current + 1 + optionCount) % optionCount,
        );
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
      } else {
        setActive((current) =>
          optionCount === 0 ? -1 : (current - 1 + optionCount) % optionCount,
        );
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open && active === 0 && canQuickAdd) {
        quickAdd();
      } else if (open && active >= quickAddOffset && filtered[active - quickAddOffset]) {
        choose(filtered[active - quickAddOffset]);
      } else if (open && filtered[0]) {
        choose(filtered[0]);
      } else if (open && canQuickAdd) {
        quickAdd();
      } else {
        setOpen(true);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
      setQuery(value);
    }
  }

  return (
    <div className="relative">
      <label htmlFor={`${listId}-input`} className="block text-sm font-semibold text-navy">
        {label}
      </label>
      <div className="flex items-start gap-2">
        <input
          id={`${listId}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && active >= 0 && active < optionCount
              ? `${listId}-option-${active}`
              : undefined
          }
          value={query}
          placeholder={placeholder}
          required={required}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
            onTextChange?.(event.target.value);
          }}
          onFocus={() => setOpen(true)}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (!next || !event.currentTarget.parentElement?.contains(next)) {
              setOpen(false);
              setQuery(value);
            }
          }}
          onKeyDown={handleKeyDown}
          className={inputClass}
        />
        {onClear && query ? (
          <button
            type="button"
            onClick={() => {
              onClear();
              setQuery("");
              setOpen(false);
              setActive(-1);
            }}
            aria-label={clearLabel}
            className="mt-1 shrink-0 rounded-xl border border-navy/15 px-3 py-2.5 text-xs font-bold text-navy"
          >
            {clearLabel}
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-label={`${label} results`}
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-navy/15 bg-white p-1 shadow-lg"
        >
          {canQuickAdd ? (
            <button
              id={`${listId}-option-0`}
              type="button"
              role="option"
              aria-selected={active === 0}
              onMouseDown={(event) => event.preventDefault()}
              onClick={quickAdd}
              className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-bold text-brand ${
                active === 0 ? "bg-brand/10" : "hover:bg-brand/5"
              }`}
            >
              {quickAddLabel}
            </button>
          ) : null}
          {filtered.map((party, index) => {
            const optionIndex = index + quickAddOffset;
            return (
              <button
                key={party.id}
                id={`${listId}-option-${optionIndex}`}
                type="button"
                role="option"
                aria-selected={optionIndex === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(party)}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm text-navy ${
                  optionIndex === active ? "bg-brand/10" : "hover:bg-navy/5"
                }`}
              >
                <strong className="block font-semibold">{party.name}</strong>
                {summary(party) ? (
                  <span className="block text-xs text-navy/55">{summary(party)}</span>
                ) : null}
              </button>
            );
          })}
          {filtered.length === 0 && !canQuickAdd ? (
            <p className="px-3 py-2 text-sm text-navy/55">{emptyLabel}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

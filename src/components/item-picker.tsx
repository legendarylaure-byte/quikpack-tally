"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { HighlightedText } from "@/components/highlighted-text";
import { formatMoney } from "@/lib/money";
import { filterSmartSearch } from "@/lib/smart-search";

const inputClass = "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm";

export interface ItemPickerOption {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  taxCategory?: string;
  salePriceMinor?: number;
  purchasePriceMinor?: number;
}

interface ItemPickerProps {
  label: string;
  value: string;
  items: ItemPickerOption[];
  onSelect: (item: ItemPickerOption) => void;
  onTextChange?: (value: string) => void;
  onQuickAdd?: (name: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  placeholder?: string;
  quickAddLabel?: string;
  emptyLabel?: string;
  required?: boolean;
  className?: string;
}

function searchValue(item: ItemPickerOption): string {
  return [item.name, item.sku, item.barcode, item.unit, item.taxCategory]
    .filter(Boolean)
    .join(" ");
}

function summary(item: ItemPickerOption): string {
  const price =
    item.purchasePriceMinor !== undefined
      ? formatMoney(item.purchasePriceMinor)
      : item.salePriceMinor !== undefined
        ? formatMoney(item.salePriceMinor)
        : "";
  return [item.sku, item.unit, price].filter(Boolean).join(" · ");
}

export function ItemPicker({
  label,
  value,
  items,
  onSelect,
  onTextChange,
  onQuickAdd,
  onClear,
  clearLabel = "Clear item",
  placeholder = "Search items…",
  quickAddLabel = "＋ New item…",
  emptyLabel = "No items found.",
  required,
}: ItemPickerProps) {
  const listId = useId();
  const selectedName = items.find((item) => item.id === value)?.name ?? value;
  const [queryState, setQueryState] = useState({ source: selectedName, query: selectedName });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  if (queryState.source !== selectedName) {
    setQueryState({ source: selectedName, query: selectedName });
  }
  const query = queryState.source === selectedName ? queryState.query : selectedName;

  function setQuery(next: string) {
    setQueryState({ source: selectedName, query: next });
  }

  const filtered = useMemo(
    () => filterSmartSearch(items, query, searchValue).slice(0, 50),
    [items, query],
  );
  const canQuickAdd = Boolean(onQuickAdd);
  const quickAddOffset = canQuickAdd ? 1 : 0;
  const optionCount = filtered.length + quickAddOffset;
  const quickAddName = query.trim();

  function choose(item: ItemPickerOption) {
    onTextChange?.(item.name);
    onSelect(item);
    setQuery(item.name);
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
      setQuery(selectedName);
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
          onFocus={() => {
          if (query === selectedName) {
            setQuery("");
          }
          setOpen(true);
        }}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (!next || !event.currentTarget.parentElement?.contains(next)) {
              setOpen(false);
              setQuery(selectedName);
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
          {filtered.map((item, index) => {
            const optionIndex = index + quickAddOffset;
            return (
              <button
                key={item.id}
                id={`${listId}-option-${optionIndex}`}
                type="button"
                role="option"
                aria-selected={optionIndex === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm text-navy ${
                  optionIndex === active ? "bg-brand/10" : "hover:bg-navy/5"
                }`}
              >
                <strong className="block font-semibold">
                  <HighlightedText value={item.name} query={query} />
                </strong>
                {summary(item) ? (
                  <span className="block text-xs text-navy/55">{summary(item)}</span>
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

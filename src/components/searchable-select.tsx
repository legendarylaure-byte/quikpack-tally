"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { HighlightedText } from "@/components/highlighted-text";
import { filterSmartSearch } from "@/lib/smart-search";

export interface SearchableOption {
  id: string;
  name: string;
  summary?: string;
}

interface SearchableSelectProps {
  label: string;
  value: string;
  options: SearchableOption[];
  onSelect: (id: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  emptyLabel?: string;
}

export function SearchableSelect({
  label,
  value,
  options,
  onSelect,
  placeholder = "Search…",
  required,
  className = "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm",
  emptyLabel = "No options found.",
}: SearchableSelectProps) {
  const listId = useId();
  const selectedName = options.find((o) => o.id === value)?.name ?? value;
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
    () => filterSmartSearch(options, query, (o) => [o.name, o.summary].filter(Boolean).join(" ")).slice(0, 50),
    [options, query],
  );

  function choose(id: string) {
    onSelect(id);
    const name = options.find((o) => o.id === id)?.name ?? id;
    setQuery(name);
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
          filtered.length === 0 ? -1 : (current + 1 + filtered.length) % filtered.length,
        );
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
      } else {
        setActive((current) =>
          filtered.length === 0 ? -1 : (current - 1 + filtered.length) % filtered.length,
        );
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open && active >= 0 && filtered[active]) {
        choose(filtered[active].id);
      } else if (open && filtered[0]) {
        choose(filtered[0].id);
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
      <input
        id={`${listId}-input`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && active >= 0 && active < filtered.length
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
        }}
        onFocus={() => setOpen(true)}
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (!next || !event.currentTarget.parentElement?.contains(next)) {
            setOpen(false);
            setQuery(selectedName);
          }
        }}
        onKeyDown={handleKeyDown}
        className={className}
      />
      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-label={`${label} results`}
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-navy/15 bg-white p-1 shadow-lg"
        >
          {filtered.map((option, index) => (
            <button
              key={option.id}
              id={`${listId}-option-${index}`}
              type="button"
              role="option"
              aria-selected={option.id === value}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option.id)}
              className={`block w-full rounded-lg px-3 py-2 text-left text-sm text-navy ${
                index === active ? "bg-brand/10" : "hover:bg-navy/5"
              }`}
            >
              <strong className="block font-semibold">
                <HighlightedText value={option.name} query={query} />
              </strong>
              {option.summary ? (
                <span className="block text-xs text-navy/55">{option.summary}</span>
              ) : null}
            </button>
          ))}
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-sm text-navy/55">{emptyLabel}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { filterModelOptions, type ModelOption } from "@/lib/model-options";
import { cn } from "@/lib/utils";

interface Props {
  id: string;
  value: string;
  options: ModelOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  descriptionId?: string;
}

function reveal(element: HTMLElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

export function SearchableSelect({
  id,
  value,
  options,
  onChange,
  placeholder = "Select or type a model…",
  disabled = false,
  invalid,
  descriptionId,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  if (options.length === 0) {
    return (
      <input
        type="text"
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={descriptionId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="input-base"
        disabled={disabled}
      />
    );
  }

  const selectedIndex = options.findIndex((option) => option.id === value);
  const displayValue = options[selectedIndex]?.label || value || placeholder;
  const filtered = filterModelOptions(options, query);
  const choices = filtered.length ? filtered : [{ id: query.trim(), label: "Use custom model" }];
  const activeIndex = Math.min(highlighted, choices.length - 1);
  const expanded = open && !disabled;

  const openMenu = () => {
    setQuery("");
    setHighlighted(Math.max(selectedIndex, 0));
    setOpen(true);
  };

  const closeMenu = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const select = (id: string) => {
    onChange(id);
    closeMenu();
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setHighlighted(Math.min(activeIndex + 1, choices.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setHighlighted(Math.max(activeIndex - 1, 0));
        break;
      case "Enter":
        event.preventDefault();
        select(choices[activeIndex].id);
        break;
      case "Escape":
        event.preventDefault();
        closeMenu();
        break;
    }
  };

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        id={id}
        aria-describedby={descriptionId}
        ref={triggerRef}
        type="button"
        aria-label={`Default Model, ${displayValue}`}
        aria-haspopup="listbox"
        aria-expanded={expanded}
        aria-controls={expanded ? listboxId : undefined}
        tabIndex={expanded ? -1 : 0}
        onMouseDown={(event) => {
          if (expanded) event.preventDefault();
        }}
        onClick={expanded ? closeMenu : openMenu}
        onKeyDown={(event) => {
          if (!expanded && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            openMenu();
          }
        }}
        className="input-base flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60"
        disabled={disabled}
      >
        <span
          className={cn("min-w-0 whitespace-normal [overflow-wrap:anywhere]", !value && "text-ink-400")}
          title={displayValue}
        >
          {displayValue}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform", expanded && "rotate-180")}
        />
      </button>

      {expanded && (
        <div ref={reveal} className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-linen-400 bg-linen-50 shadow-lg">
          <div className="relative border-b border-linen-300 p-2">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
            />
            <input
              autoFocus
              type="search"
              role="combobox"
              aria-label="Search models"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls={listboxId}
              aria-activedescendant={`${listboxId}-option-${activeIndex}`}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setHighlighted(0);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search models…"
              className="input-base input-search"
            />
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Models"
            tabIndex={-1}
            onMouseDown={(event) => event.preventDefault()}
            className="max-h-[min(14rem,42dvh)] overflow-y-auto overscroll-contain"
          >
            {choices.map((option, index) => (
              <li
                ref={index === activeIndex ? reveal : undefined}
                id={`${listboxId}-option-${index}`}
                key={option.id}
                role="option"
                aria-selected={option.id === value}
                onClick={() => select(option.id)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 border-l-2 py-2 pl-2.5 pr-3 text-sm text-ink-700 transition-colors",
                  index === activeIndex
                    ? "border-clay-500 bg-clay-50"
                    : "border-transparent hover:bg-linen-200",
                )}
              >
                <span className="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]">
                  <span className="block font-medium">{option.label}</span>
                  {option.id !== option.label && (
                    <span className="block text-xs text-ink-500">{option.id}</span>
                  )}
                </span>
                {option.id === value && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-semantic-primary" />}
              </li>
            ))}
          </ul>

          <div role="status" className="border-t border-linen-300 px-3 py-1.5 text-xs text-ink-500">
            {filtered.length === 0
              ? "No matching models"
              : `${filtered.length} of ${options.length} ${options.length === 1 ? "model" : "models"}`}
          </div>
        </div>
      )}
    </div>
  );
}

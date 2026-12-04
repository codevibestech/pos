import { IconButton, Button } from "./Button.tsx";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useDropdownPopover } from "../hooks/useDropdownPopover.ts";
import { PopoverPanel } from "./PopoverPanel.tsx";
import { LoadMoreButton } from "./Pagination.tsx";
import { FormInput } from "./FormControls.tsx";
import { LoadingSpinner } from "./AsyncState.tsx";

interface SearchSelectProps {
  label: string;
  placeholder?: string;
  hideLabel?: boolean;
  name?: string;
  invalid?: boolean;
  options: readonly {
    readonly id: string;
    readonly label: string;
    readonly searchText?: string;
    readonly content?: ReactNode;
  }[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  clearOnSearch?: boolean;
  stackedLabel?: boolean;
  persistentLabel?: boolean;
  menuHeight?: number;
  onSearchChange?: (query: string) => void;
  onOpenChange?: (open: boolean) => void;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onLoadMore?: (() => void) | undefined;
}

export function SearchSelect({
  name,
  invalid,
  label,
  placeholder = "Type to search",
  hideLabel = false,
  options,
  value,
  onChange,
  required = false,
  clearOnSearch = true,
  stackedLabel = false,
  persistentLabel = false,
  menuHeight,
  onSearchChange,
  onOpenChange,
  loading = false,
  error,
  onRetry,
  onLoadMore,
}: SearchSelectProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(-1);
    onOpenChange?.(false);
  }, [onOpenChange]);
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close, menuHeight);
  const selected = options.find((option) => option.id === value);
  const filtered = onSearchChange
    ? options
    : options.filter((option) =>
        (option.searchText ?? option.label).toLowerCase().includes(query.toLowerCase()),
      );
  const choose = (option: (typeof options)[number]) => {
    onChange(option.id);
    close();
    inputRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className={`flex min-w-0 flex-col gap-1.5 text-ink-muted${stackedLabel ? "" : " text-xs"}`}
    >
      <label
        className={hideLabel ? "sr-only" : stackedLabel ? undefined : "outlined-field-caption"}
        data-persistent={persistentLabel || undefined}
        htmlFor={id}
      >
        {label}
        {required && <span className="text-danger"> *</span>}
      </label>
      <div ref={anchorRef} className="search-select-anchor relative">
        <Search
          size={15}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
        />
        <FormInput
          name={name}
          aria-invalid={invalid}
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          required={required}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? `${id}-options` : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
          placeholder={placeholder}
          value={open ? query : (selected?.label ?? "")}
          className={`${stackedLabel ? "" : "h-10 "}w-full rounded border border-border-strong bg-white pr-9 pl-9 text-xs text-ink-body outline-none focus:border-primary focus:ring-2 focus:ring-primary-tint`}
          onClick={() => {
            setQuery("");
            onSearchChange?.("");
            setOpen(true);
            onOpenChange?.(true);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            onSearchChange?.(event.target.value);
            if (clearOnSearch) onChange("");
            setActive(-1);
            setOpen(true);
            onOpenChange?.(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              onOpenChange?.(true);
              if (loading || error) return;
              const next = filtered.length
                ? (active + (event.key === "ArrowDown" ? 1 : -1) + filtered.length) %
                  filtered.length
                : -1;
              setActive(next);
              requestAnimationFrame(() =>
                document
                  .getElementById(`${id}-option-${next}`)
                  ?.scrollIntoView({ block: "nearest" }),
              );
            }
            if (event.key === "Enter" && open) {
              event.preventDefault();
              if (!loading && !error && active >= 0 && filtered[active]) choose(filtered[active]);
            }
            if (event.key === "Tab") close();
          }}
        />
        <IconButton
          type="button"
          aria-label={`Show ${label} options`}
          className="absolute inset-y-0 right-0 px-3 text-ink-muted"
          onClick={() => {
            setQuery("");
            onSearchChange?.("");
            setActive(-1);
            setOpen(!open);
            onOpenChange?.(!open);
          }}
        >
          <ChevronDown size={15} />
        </IconButton>
      </div>
      {open && (
        <PopoverPanel
          ref={menuRef}
          id={`${id}-options`}
          role="listbox"
          aria-label={label}
          style={position}
          className="overflow-y-auto rounded border border-border-strong bg-white p-1 text-ink-body shadow-lg"
        >
          {loading && <LoadingSpinner compact label={`Loading ${label} options`} />}
          {error && (
            <div role="alert" className="px-3 py-2 text-xs text-danger">
              {error}
              {onRetry && (
                <Button type="button" onClick={onRetry}>
                  Retry
                </Button>
              )}
            </div>
          )}
          {!loading &&
            !error &&
            (filtered.length ? (
              filtered.map((option, index) => (
                <Button
                  key={option.id}
                  id={`${id}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={value === option.id}
                  tabIndex={-1}
                  className={`block w-full rounded px-3 py-2 text-left text-xs hover:bg-primary-tint focus:bg-primary-tint focus:outline-none ${active === index ? "bg-primary-tint" : ""}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                >
                  {option.content ?? option.label}
                </Button>
              ))
            ) : (
              <p className="px-3 py-2 text-xs text-ink-muted">No matching options</p>
            ))}
          {onLoadMore && !loading && !error && (
            <LoadMoreButton
              className="w-full px-3 py-2 text-xs text-primary-deep"
              onClick={onLoadMore}
            />
          )}
        </PopoverPanel>
      )}
    </div>
  );
}

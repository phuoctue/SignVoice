"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { MaterialIcon } from "./material-icon";
import { useDismiss } from "./use-dismiss";

export type SelectFieldProps = {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  disabled?: boolean;
  searchable?: boolean;
  error?: string;
  testId?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  onChange: (value: string) => void;
};

/** A listbox that opens in place, right below its trigger. */
export function SelectField({
  label,
  value,
  options,
  disabled = false,
  searchable = false,
  error,
  testId,
  placeholder,
  searchPlaceholder = "Tìm trong danh sách",
  emptyText = "Không tìm thấy lựa chọn phù hợp.",
  onChange,
}: SelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const unavailable = disabled || options.length === 0;
  const showSearch = searchable || options.length > 8;
  const filtered = options.filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()));

  function close(returnFocus: boolean) {
    setOpen(false);
    setSearch("");
    if (returnFocus) trigger.current?.focus();
  }

  useDismiss(root, open, (by) => close(by === "escape"));

  useEffect(() => {
    if (!open) return;
    const find = (selector: string) => panel.current?.querySelector<HTMLElement>(selector);
    (find("input") ?? find("[aria-selected=true]") ?? find("[role=option]"))?.focus({ preventScroll: true });
    find("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  function choose(next: string) {
    onChange(next);
    close(true);
  }

  function move(event: KeyboardEvent) {
    const rows = Array.from<Element | null>(panel.current?.querySelectorAll("[role=option]") ?? []);
    const at = rows.indexOf(document.activeElement);
    const typing = at < 0;
    let next: number | undefined;
    if (event.key === "ArrowDown") next = Math.min(at + 1, rows.length - 1);
    else if (event.key === "ArrowUp") next = at - 1;
    // Home and End move the caret while the search box has focus.
    else if (event.key === "Home" && !typing) next = 0;
    else if (event.key === "End" && !typing) next = rows.length - 1;
    else if (event.key === "Enter" && typing) {
      event.preventDefault();
      if (filtered[0]) choose(filtered[0].value);
    }
    if (next === undefined) return;
    event.preventDefault();
    ((rows[next] ?? panel.current?.querySelector("input") ?? rows[0]) as HTMLElement | null)?.focus();
  }

  return (
    <div ref={root} className="lib-select">
      <div className="lib-field-wrap">
        <span id={id} className="lib-field-label">{label}</span>
        <button
          ref={trigger}
          type="button"
          className="lib-field-box"
          data-testid={testId}
          data-open={open}
          aria-labelledby={`${id} ${id}-value`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? `${id}-list` : undefined}
          aria-disabled={unavailable ? "true" : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onClick={() => {
            if (open) close(true);
            else if (!unavailable) setOpen(true);
          }}
          onKeyDown={(event) => {
            if (open || unavailable || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
            event.preventDefault();
            setOpen(true);
          }}
        >
          <span id={`${id}-value`} className="lib-select-value">
            {options.find((option) => option.value === value)?.label ?? placeholder ?? `Chọn ${label.toLowerCase()}`}
          </span>
          <MaterialIcon name={open ? "expand_less" : "expand_more"} className="size-[22px] shrink-0 text-muted-foreground" />
        </button>

        {open && (
          // biome-ignore lint/a11y/noStaticElementInteractions: Arrow keys move between the focusable options inside.
          <div ref={panel} className="lib-select-panel" onKeyDown={move}>
            {showSearch && (
              <div className="lib-select-search">
                <MaterialIcon name="search" className="size-5 shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  aria-label={searchPlaceholder}
                  placeholder={searchPlaceholder}
                  className="lib-field-input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            )}
            <div id={`${id}-list`} className="lib-select-list" role="listbox" aria-label={label}>
              {filtered.map((option) => (
                <button
                  key={option.value || "__all__"}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  tabIndex={option.value === value ? 0 : -1}
                  className="lib-choice-row"
                  data-testid={testId ? `${testId}-option-${option.value || "ALL"}` : undefined}
                  onClick={() => choose(option.value)}
                >
                  <span>{option.label}</span>
                  {option.value === value && <MaterialIcon name="check_circle" className="size-5 shrink-0" />}
                </button>
              ))}
            </div>
            {filtered.length === 0 && <p className="lib-select-none" role="status">{emptyText}</p>}
          </div>
        )}
      </div>
      {error && <span id={`${id}-error`} className="lib-select-error" role="alert">{error}</span>}
    </div>
  );
}

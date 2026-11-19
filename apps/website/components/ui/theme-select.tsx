"use client";

import { useId, useSyncExternalStore } from "react";
import { themeStorageKey } from "../../lib/theme-preference";
import { Icon } from "./icon";

const themeChanged = "signvoice-theme-change";

function subscribe(update: () => void) {
  function storageChanged(event: StorageEvent) {
    if (event.key !== null && event.key !== themeStorageKey) return;
    const theme = currentTheme();
    updateRoot(theme);
    update();
  }
  window.addEventListener(themeChanged, update);
  window.addEventListener("storage", storageChanged);
  return () => {
    window.removeEventListener(themeChanged, update);
    window.removeEventListener("storage", storageChanged);
  };
}

function updateRoot(theme: string | null) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function currentTheme() {
  try {
    const theme = localStorage.getItem(themeStorageKey);
    return theme === "light" || theme === "dark" ? theme : "system";
  } catch {
    return document.documentElement.dataset.theme ?? "system";
  }
}

const systemTheme = () => "system";
const choices = [
  { value: "light", text: "Sáng", icon: "sun" },
  { value: "dark", text: "Tối", icon: "moon" },
  { value: "system", text: "Hệ thống", icon: "monitor" },
] as const;

export function ThemeSelect() {
  // Use the same snapshot on the server and for hydration. The head script styles the root first.
  const theme = useSyncExternalStore(subscribe, currentTheme, systemTheme);
  const group = useId();
  return <div className="theme-choice" role="radiogroup" aria-label="Giao diện màu">
    {choices.map(({ value, text, icon }) => <label key={value}>
      <input className="sr-only" type="radio" value={value} name={group} checked={theme === value} onChange={() => {
        updateRoot(value);
        try {
          if (value === "system") localStorage.removeItem(themeStorageKey);
          else localStorage.setItem(themeStorageKey, value);
        } catch { /* The choice still applies for the current document. */ }
        window.dispatchEvent(new Event(themeChanged));
      }} />
      <span><Icon name={icon} />{text}</span>
    </label>)}
  </div>;
}

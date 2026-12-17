"use client";

import { Palette } from "lucide-react";
import { useT } from "../lib/i18n/client";
import { useOptionalThemeAppearance } from "./theme-provider";
import "./theme-picker.css";

/** Desktop header palette button for AppShell and AdminShell. */
export function AppThemeButton() {
  const t = useT("shell");
  const ctx = useOptionalThemeAppearance();
  if (!ctx) return null;

  return (
    <button
      type="button"
      className="sv-header-theme-btn"
      aria-label={t("themePickerOpenAria")}
      aria-haspopup="dialog"
      aria-expanded={ctx.pickerOpen}
      title={t("themePickerOpen")}
      data-testid="header-theme-button"
      onClick={(event) => ctx.openPicker(event.currentTarget)}
    >
      <Palette size={18} aria-hidden="true" />
      <span className="sv-header-theme-label">{t("themePickerOpen")}</span>
    </button>
  );
}

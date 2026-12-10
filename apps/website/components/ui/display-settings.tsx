"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  applyContrastPreference,
  applyFontSizePreference,
  applyThemePreference,
  type ContrastPreference,
  DISPLAY_PREFS_EVENT,
  type DisplaySettingsState,
  type FontSizeChoice,
  readDisplaySettings,
  THEME_CHANGE_EVENT,
  type ThemePreference,
} from "../../lib/display-prefs";
import { Icon } from "./icon";
import { useLocalePreferences, useT } from "../../lib/i18n/client";
import "./display-settings.css";

const defaultSettings: DisplaySettingsState = {
  theme: "auto",
  fontSize: "16",
  contrast: "standard",
};

const themeOptions: readonly { value: ThemePreference; label: "light" | "dark" | "automatic"; icon: "sun" | "moon" | "monitor" }[] = [
  { value: "light", label: "light", icon: "sun" },
  { value: "dark", label: "dark", icon: "moon" },
  { value: "auto", label: "automatic", icon: "monitor" },
];

const fontSizeOptions: readonly { value: FontSizeChoice; label: "standard" | "large"; previewClass: string }[] = [
  { value: "16", label: "standard", previewClass: "settings-text-standard" },
  { value: "18", label: "large", previewClass: "settings-text-large" },
];

const contrastOptions: readonly { value: ContrastPreference; label: "standard" | "high" }[] = [
  { value: "standard", label: "standard" },
  { value: "high", label: "high" },
];

function SlidersIcon() {
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="4" y1="6" x2="20" y2="6" />
      <circle cx="9" cy="6" r="2.2" fill="var(--surface)" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <circle cx="15" cy="12" r="2.2" fill="var(--surface)" />
      <line x1="4" y1="18" x2="20" y2="18" />
      <circle cx="10" cy="18" r="2.2" fill="var(--surface)" />
    </svg>
  );
}

export function DisplaySettings() {
  const t = useT("shell");
  const { locale, switchLocale, busy, error } = useLocalePreferences();
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<DisplaySettingsState>(defaultSettings);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const uid = useId();
  const panelId = `${uid}-panel`;
  const titleId = `${uid}-title`;

  useEffect(() => {
    const sync = () => setPrefs(readDisplaySettings());
    sync();
    window.addEventListener(DISPLAY_PREFS_EVENT, sync);
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(DISPLAY_PREFS_EVENT, sync);
      window.removeEventListener(THEME_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const node = containerRef.current;
      if (node && event.target instanceof Node && !node.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const onThemeChange = (value: ThemePreference) => {
    setPrefs((prev) => ({ ...prev, theme: value }));
    applyThemePreference(value);
  };

  const onFontSizeChange = (value: FontSizeChoice) => {
    setPrefs((prev) => ({ ...prev, fontSize: value }));
    applyFontSizePreference(Number(value));
  };

  const onContrastChange = (value: ContrastPreference) => {
    setPrefs((prev) => ({ ...prev, contrast: value }));
    applyContrastPreference(value);
  };

  return (
    <div className="settings-control" ref={containerRef}>
      <button
        ref={buttonRef}
        type="button"
        className="mast-icon settings-toggle"
        aria-label={t("settingsTitle")}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <SlidersIcon />
      </button>

      <div
        id={panelId}
        className="settings-panel"
        role="dialog"
        aria-labelledby={titleId}
        hidden={!open}
      >
        <p id={titleId} className="settings-title">{t("settingsTitle")}</p>

        <fieldset className="settings-group">
          <legend>{t("theme")}</legend>
          <div className="settings-segment settings-theme">
            {themeOptions.map((option) => (
              <label key={option.value}>
                <input
                  type="radio"
                  name={`${uid}-theme`}
                  value={option.value}
                  checked={prefs.theme === option.value}
                  onChange={() => onThemeChange(option.value)}
                />
                <span>
                  <Icon name={option.icon} />
                  {t(option.label)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="settings-group">
          <legend>{t("fontSize")}</legend>
          <div className="settings-segment settings-text">
            {fontSizeOptions.map((option) => (
              <label key={option.value}>
                <input
                  type="radio"
                  name={`${uid}-font-size`}
                  value={option.value}
                  checked={prefs.fontSize === option.value}
                  onChange={() => onFontSizeChange(option.value)}
                />
                <span>
                  <span className={`settings-text-sample ${option.previewClass}`} aria-hidden="true">Aa</span>
                  {t(option.label)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="settings-group">
          <legend>{t("contrast")}</legend>
          <div className="settings-segment">
            {contrastOptions.map((option) => (
              <label key={option.value}>
                <input
                  type="radio"
                  name={`${uid}-contrast`}
                  value={option.value}
                  checked={prefs.contrast === option.value}
                  onChange={() => onContrastChange(option.value)}
                />
                <span>{t(option.label)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="settings-group" disabled={busy}>
          <legend>{t("language")}</legend>
          <div className="settings-segment">
            {([ ["en", "English"], ["vi", "Tiếng Việt"] ] as const).map(([value, label]) => (
              <label key={value} lang={value}>
                <input
                  type="radio"
                  name={`${uid}-language`}
                  value={value}
                  checked={locale === value}
                  onChange={() => { void switchLocale(value); }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p role="status">{t(error)}</p>}
      </div>
    </div>
  );
}

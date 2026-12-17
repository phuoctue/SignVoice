"use client";

import { Check, Monitor, Moon, Palette, Sparkles, Sun, X } from "lucide-react";
import { type CSSProperties, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useT } from "../lib/i18n/client";
import {
  currentVietnamSeason,
  resolveDefaultTheme,
  resolvePrimaryGradientEnd,
  type ThemeDto,
  type ThemeMode,
  type ThemeSeason,
  themeArtworkUrl,
} from "../lib/themes";
import { useThemeAppearance } from "./theme-provider";
import "./theme-picker.css";

function getFocusable(root: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const checkedRadioGroups = new Set<string>();
  for (const radio of root.querySelectorAll<HTMLInputElement>(
    'input[type="radio"]:not([disabled]):checked',
  )) {
    if (radio.name) checkedRadioGroups.add(radio.name);
  }
  const seenRadioGroups = new Set<string>();
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (
      el.hasAttribute("inert") ||
      el.getAttribute("aria-hidden") === "true" ||
      !(el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0)
    ) {
      return false;
    }
    if (el instanceof HTMLInputElement && el.type === "radio" && el.name) {
      if (checkedRadioGroups.has(el.name)) return el.checked;
      if (seenRadioGroups.has(el.name)) return false;
      seenRadioGroups.add(el.name);
    }
    return true;
  });
}

function seasonMessageKey(season?: ThemeSeason) {
  switch (season ?? currentVietnamSeason()) {
    case "SPRING":
      return "themeSeasonSpring" as const;
    case "SUMMER":
      return "themeSeasonSummer" as const;
    case "AUTUMN":
      return "themeSeasonAutumn" as const;
    case "WINTER":
      return "themeSeasonWinter" as const;
  }
}

function cardThemeStyle(theme: ThemeDto, dark: boolean): CSSProperties {
  const p = dark ? theme.palette.dark : theme.palette.light;
  return {
    "--card-primary": p.primary,
    "--card-primary-fg": p.primaryContrast,
    "--card-accent": p.accent,
    "--card-grad-end": resolvePrimaryGradientEnd(p),
    "--card-surface": p.surface,
    "--card-surface-alt": p.surfaceAlt,
    "--card-ink": p.text,
    "--card-muted": p.mutedText,
  } as CSSProperties;
}

function PaletteDots({ theme, dark, className = "" }: { theme: ThemeDto; dark: boolean; className?: string }) {
  const p = dark ? theme.palette.dark : theme.palette.light;
  return (
    <span className={`sv-picker-dots${className ? ` ${className}` : ""}`} aria-hidden="true">
      <span className="sv-picker-dot" style={{ backgroundColor: p.primary }} />
      <span className="sv-picker-dot" style={{ backgroundColor: p.accent }} />
      <span className="sv-picker-dot" style={{ backgroundColor: p.surfaceAlt }} />
    </span>
  );
}

export function ThemePickerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT("shell");
  const {
    appearance,
    prefs,
    resolved,
    reducedMotion,
    isSignedIn,
    saving,
    saveError,
    updatePreferences,
  } = useThemeAppearance();

  const titleId = useId();
  const descId = useId();
  const themeLegendId = useId();
  const modeLabelId = useId();
  const themeGroupName = `sv-theme-choice-${titleId}`;
  const modeGroupName = `sv-theme-mode-${titleId}`;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const wrapper = wrapperRef.current;
    const dialog = dialogRef.current;
    const madeInert: HTMLElement[] = [];
    for (const child of Array.from(document.body.children)) {
      if (
        child instanceof HTMLElement &&
        child !== wrapper &&
        !child.contains(wrapper) &&
        !child.inert
      ) {
        child.inert = true;
        madeInert.push(child);
      }
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === "Tab" && dialog) {
        const focusable = getFocusable(dialog);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      for (const el of madeInert) el.inert = false;
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const isDark = resolved.effectiveMode === "dark";
  const enabledThemes = appearance.themes.filter((item) => item.enabled);
  const defaultTheme = resolveDefaultTheme(appearance);
  const standardThemes = enabledThemes.filter(
    (item) => item.key !== "default" && item.kind === "STANDARD",
  );
  const seasonalTheme = resolved.seasonalTheme;
  const showSeasonal = appearance.appearance.seasonalEnabled && seasonalTheme !== null;
  const checkedThemeKey =
    showSeasonal && prefs.themeKey === "seasonal"
      ? "seasonal"
      : prefs.themeKey === "default"
        ? "default"
        : standardThemes.some((item) => item.key === prefs.themeKey)
          ? prefs.themeKey
          : showSeasonal && seasonalTheme && resolved.theme.key === seasonalTheme.key
            ? "seasonal"
            : "default";
  const defaultOptionTitle =
    defaultTheme.key === "default"
      ? defaultTheme.name === "SignVoice"
        ? t("themePickerDefaultTitle")
        : defaultTheme.name
      : `${t("themePickerDefaultTitle")} · ${defaultTheme.name}`;

  const seasonLabel = t(seasonMessageKey(seasonalTheme?.season));
  const modeLabel =
    prefs.themeMode === "LIGHT"
      ? t("themePickerModeLight")
      : prefs.themeMode === "DARK"
        ? t("themePickerModeDark")
        : t("themePickerModeSystem");

  const selectedDisplayName = resolved.isSeasonalSelection && seasonalTheme
    ? t("themePickerSeasonalWithName", { season: seasonLabel })
    : resolved.theme.key === "default" && resolved.theme.name === "SignVoice"
      ? t("themePickerDefaultTitle")
      : resolved.theme.name;

  const modes: readonly { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: "LIGHT", label: t("themePickerModeLight"), icon: Sun },
    { value: "DARK", label: t("themePickerModeDark"), icon: Moon },
    { value: "SYSTEM", label: t("themePickerModeSystem"), icon: Monitor },
  ];

  const selectTheme = (key: string) => {
    void updatePreferences({ themeKey: key });
  };

  const selectMode = (mode: ThemeMode) => {
    void updatePreferences({ themeMode: mode });
  };

  const toggleMotion = () => {
    if (reducedMotion) return;
    void updatePreferences({ backgroundMotion: !prefs.backgroundMotion });
  };

  return createPortal(
    <div
      ref={wrapperRef}
      className="sv-picker-backdrop"
      data-testid="theme-picker-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="sv-picker-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        data-testid="theme-picker-dialog"
      >
        <div className="sv-picker-head">
          <div className="sv-picker-title-wrap">
            <span className="sv-picker-title-icon" aria-hidden="true">
              <Palette size={20} />
            </span>
            <div>
              <h2 id={titleId}>{t("themePickerTitle")}</h2>
              <p id={descId}>{t("themePickerSubtitle")}</p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="sv-picker-close"
            aria-label={t("themePickerClose")}
            data-testid="theme-picker-close"
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="sv-picker-body">
          <div
            className="sv-picker-group"
            role="radiogroup"
            aria-labelledby={themeLegendId}
            data-testid="theme-picker-radiogroup"
          >
            <span id={themeLegendId} className="sr-only">{t("themePickerTitle")}</span>

            {showSeasonal && seasonalTheme && (
              <label
                className="sv-picker-row-card"
                data-checked={checkedThemeKey === "seasonal" ? "true" : "false"}
                data-testid="theme-option-seasonal"
                style={cardThemeStyle(seasonalTheme, isDark)}
              >
                <input
                  type="radio"
                  name={themeGroupName}
                  value="seasonal"
                  checked={checkedThemeKey === "seasonal"}
                  className="sv-picker-radio-input"
                  onChange={() => selectTheme("seasonal")}
                />
                <span className="sv-picker-thumb sv-picker-thumb-wide" aria-hidden="true">
                  {/* biome-ignore lint/performance/noImgElement: Local bundled SVG illustration. */}
                  <img src={themeArtworkUrl(seasonalTheme.artworkKey)} alt="" width={160} height={90} />
                </span>
                <span className="sv-picker-row-copy">
                  <span className="sv-picker-row-title">
                    <Sparkles size={15} aria-hidden="true" />
                    <span>{t("themePickerSeasonalWithName", { season: seasonLabel })}</span>
                    <PaletteDots theme={seasonalTheme} dark={isDark} />
                  </span>
                  <span className="sv-picker-row-sub">
                    {seasonalTheme.tagline || t("themePickerSeasonalHint")}
                  </span>
                </span>
                <span className="sv-picker-radio-dot" aria-hidden="true">
                  {checkedThemeKey === "seasonal" && <Check size={14} strokeWidth={2.8} />}
                </span>
              </label>
            )}

            <label
              className="sv-picker-row-card"
              data-checked={checkedThemeKey === "default" ? "true" : "false"}
              data-testid="theme-option-default"
              style={cardThemeStyle(defaultTheme, isDark)}
            >
              <input
                type="radio"
                name={themeGroupName}
                value="default"
                checked={checkedThemeKey === "default"}
                className="sv-picker-radio-input"
                onChange={() => selectTheme("default")}
              />
              <span className="sv-picker-thumb sv-picker-thumb-wide" aria-hidden="true">
                {/* biome-ignore lint/performance/noImgElement: Local bundled SVG illustration. */}
                <img src={themeArtworkUrl(defaultTheme.artworkKey)} alt="" width={160} height={90} />
              </span>
              <span className="sv-picker-row-copy">
                <span className="sv-picker-row-title">
                  <span>{defaultOptionTitle}</span>
                  <PaletteDots theme={defaultTheme} dark={isDark} />
                </span>
                <span className="sv-picker-row-sub">
                  {defaultTheme.tagline || t("themePickerDefaultTagline")}
                </span>
              </span>
              <span className="sv-picker-radio-dot" aria-hidden="true">
                {checkedThemeKey === "default" && <Check size={14} strokeWidth={2.8} />}
              </span>
            </label>

            {standardThemes.length > 0 && (
              <>
                <p className="sv-picker-section-label">{t("themePickerGridLabel")}</p>
                <div className="sv-picker-grid">
                  {standardThemes.map((item, idx) => {
                    const checked = checkedThemeKey === item.key;
                    const num = String(idx + 1).padStart(2, "0");
                    return (
                      <label
                        key={item.key}
                        className="sv-picker-card"
                        data-checked={checked ? "true" : "false"}
                        data-testid={`theme-option-${item.key}`}
                        style={cardThemeStyle(item, isDark)}
                      >
                        <input
                          type="radio"
                          name={themeGroupName}
                          value={item.key}
                          checked={checked}
                          className="sv-picker-radio-input"
                          onChange={() => selectTheme(item.key)}
                        />
                        <span className="sv-picker-art">
                          {/* biome-ignore lint/performance/noImgElement: Local bundled SVG illustration. */}
                          <img
                            src={themeArtworkUrl(item.artworkKey)}
                            alt=""
                            width={320}
                            height={180}
                            loading="lazy"
                          />
                          <span className="sv-picker-index" aria-hidden="true">{num}</span>
                          <PaletteDots theme={item} dark={isDark} className="sv-picker-card-dots" />
                        </span>
                        <span className="sv-picker-card-body">
                          <span className="sv-picker-card-copy">
                            <strong>{item.name}</strong>
                            {item.tagline && <span>{item.tagline}</span>}
                          </span>
                          <span className="sv-picker-radio-dot" aria-hidden="true">
                            {checked && <Check size={14} strokeWidth={2.8} />}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="sv-picker-control-box">
            <div className="sv-picker-control-label">
              <strong id={modeLabelId}>{t("themePickerModeLabel")}</strong>
            </div>
            <div
              className="sv-picker-mode-group"
              role="radiogroup"
              aria-labelledby={modeLabelId}
              data-testid="theme-mode-radiogroup"
            >
              {modes.map(({ value, label, icon: ModeIcon }) => {
                const checked = prefs.themeMode === value;
                return (
                  <label
                    key={value}
                    className="sv-picker-mode-btn"
                    data-checked={checked ? "true" : "false"}
                    data-testid={`theme-mode-${value.toLowerCase()}`}
                  >
                    <input
                      type="radio"
                      name={modeGroupName}
                      value={value}
                      checked={checked}
                      className="sv-picker-radio-input"
                      onChange={() => selectMode(value)}
                    />
                    <ModeIcon size={15} aria-hidden="true" />
                    <span>{label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="sv-picker-control-box">
            <div className="sv-picker-control-label">
              <strong id={`${titleId}-motion`}>{t("themePickerMotionLabel")}</strong>
              <small id={`${titleId}-motion-hint`}>
                {reducedMotion ? t("themePickerMotionReduced") : t("themePickerMotionHint")}
              </small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!reducedMotion && prefs.backgroundMotion}
              aria-labelledby={`${titleId}-motion`}
              aria-describedby={`${titleId}-motion-hint`}
              disabled={reducedMotion}
              className="sv-picker-switch"
              data-testid="theme-motion-switch"
              onClick={toggleMotion}
            >
              <span className="sv-picker-switch-thumb" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="sv-picker-foot">
          <div className="sv-picker-status" role="status" aria-live="polite" data-testid="theme-picker-status">
            {saving
              ? t("themePickerSelectedSaving")
              : saveError
                ? t("themeSaveFallbackNotice")
                : isSignedIn
                  ? t("themePickerSelectedAccount", { name: selectedDisplayName, mode: modeLabel })
                  : t("themePickerSelectedLocal", { name: selectedDisplayName, mode: modeLabel })}
          </div>
          <button
            type="button"
            className="sv-picker-done"
            data-testid="theme-picker-done"
            onClick={onClose}
          >
            {t("themePickerDone")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

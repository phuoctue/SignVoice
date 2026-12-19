"use client";
import { Palette } from "lucide-react";
import { useEffect } from "react";
import { useThemeAppearance } from "../../../../../components/theme-provider";
import { Button } from "../../../../../components/ui-app/button";
import { applyDisplayPrefs } from "../../../../../lib/display-prefs";
import { useAppLabel } from "../../../../../lib/i18n/app-label";
import { useLocalePreferences, useT } from "../../../../../lib/i18n/client";
import { type ThemeMode, themeArtworkUrl } from "../../../../../lib/themes";
import { PreferencesFrame, Switch, usePreferences } from "../preferences";
import "../../../../../components/theme-picker.css";

const modes: readonly [ThemeMode, string][] = [
  ["SYSTEM", "Hệ thống"],
  ["LIGHT", "Sáng"],
  ["DARK", "Tối"],
];
const sizes = [14, 16, 18, 20, 24] as const;

export function AppearancePanel() {
  const label = useAppLabel();
  const t = useT("app");
  const tShell = useT("shell");
  const language = useLocalePreferences();
  const state = usePreferences();
  const { data, saving, save } = state;
  const themeCtx = useThemeAppearance();

  useEffect(() => {
    if (data) applyDisplayPrefs(data.fontSize);
  }, [data]);

  const activeTheme = themeCtx.resolved.theme;
  const isDark = themeCtx.resolved.effectiveMode === "dark";
  const activePalette = isDark ? activeTheme.palette.dark : activeTheme.palette.light;
  const activeTitle =
    themeCtx.resolved.isSeasonalSelection && themeCtx.resolved.seasonalTheme
      ? tShell("themePickerSeasonalTitle")
      : activeTheme.key === "default" && activeTheme.name === "SignVoice"
        ? tShell("themePickerDefaultTitle")
        : activeTheme.name;
  const activeTagline =
    activeTheme.tagline ||
    (activeTheme.key === "default" ? tShell("themePickerDefaultTagline") : "");

  return (
    <PreferencesFrame state={state}>
      <fieldset className="account-field-group account-language" disabled={language.busy}>
        <legend className="account-field-label">{t("language")}</legend>
        <p className="account-hint-note">{t("languageHint")}</p>
        {(["vi", "en"] as const).map((locale) => (
          <label key={locale} lang={locale}>
            <input
              type="radio"
              name="account-language"
              value={locale}
              checked={language.locale === locale}
              onChange={() => void language.switchLocale(locale)}
            />
            {locale === "en" ? "English" : "Tiếng Việt"}
          </label>
        ))}
      </fieldset>

      {themeCtx.isSignedIn && <div className="account-field-group">
        <span className="account-field-label">{t("interfaceTheme")}</span>
        <div className="sv-profile-theme-card" data-testid="profile-theme-summary">
          <span className="sv-picker-thumb" aria-hidden="true">
            {/* biome-ignore lint/performance/noImgElement: Local bundled SVG illustration. */}
            <img src={themeArtworkUrl(activeTheme.artworkKey)} alt="" width={80} height={45} />
          </span>
          <div className="sv-profile-theme-copy">
            <strong>{activeTitle}</strong>
            {activeTagline && <small>{activeTagline}</small>}
            <span className="sv-picker-dots" aria-hidden="true">
              <span className="sv-picker-dot" style={{ backgroundColor: activePalette.primary }} />
              <span className="sv-picker-dot" style={{ backgroundColor: activePalette.accent }} />
              <span className="sv-picker-dot" style={{ backgroundColor: activePalette.surfaceAlt }} />
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            data-testid="profile-open-theme-picker"
            onClick={(event) => themeCtx.openPicker(event.currentTarget)}
          >
            <Palette size={16} aria-hidden="true" />
            <span>{t("changeInterfaceTheme")}</span>
          </Button>
        </div>
      </div>}

      {data && (
        <>
          {themeCtx.isSignedIn && <>
          <div className="account-field-group">
            <span className="account-field-label">{t("theme")}</span>
            <fieldset className="account-segmented" aria-label={t("theme")}>
              {modes.map(([mode, modeLabel]) => (
                <button
                  key={mode}
                  type="button"
                  className="account-segment"
                  aria-pressed={themeCtx.prefs.themeMode === mode}
                  disabled={saving || themeCtx.saving}
                  onClick={() => {
                    void themeCtx.updatePreferences({ themeMode: mode });
                  }}
                >
                  {label(modeLabel)}
                </button>
              ))}
            </fieldset>
          </div>

          <Switch
            id="appearance-bg-motion"
            label={t("backgroundMotion")}
            hint={
              themeCtx.reducedMotion
                ? t("backgroundMotionReduced")
                : t("backgroundMotionHint")
            }
            checked={!themeCtx.reducedMotion && themeCtx.prefs.backgroundMotion}
            disabled={themeCtx.reducedMotion || saving || themeCtx.saving}
            change={(checked) => {
              void themeCtx.updatePreferences({ backgroundMotion: checked });
            }}
          />
          </>}

          <div className="account-field-group">
            <div className="account-slider-head">
              <span className="account-field-label">{t("fontSize")}</span>
              <span className="account-slider-value">
                {Math.round(data.fontSize)}px ({Math.round((data.fontSize / 16) * 100)}%)
              </span>
            </div>
            <fieldset className="account-size-grid" aria-label={t("fontSize")}>
              {sizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  className="account-size-btn"
                  title={`${size}px`}
                  aria-pressed={Math.round(data.fontSize) === size}
                  disabled={saving}
                  onClick={() =>
                    void save({ fontSize: size }).then((ok) => ok && applyDisplayPrefs(size))
                  }
                >
                  {size}
                </button>
              ))}
            </fieldset>
          </div>
          <p className="account-hint-note">{t("appliedImmediatelyAndSyncedToYourAccount")}</p>
        </>
      )}
    </PreferencesFrame>
  );
}

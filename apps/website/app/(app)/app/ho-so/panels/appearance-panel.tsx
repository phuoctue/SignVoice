"use client";

import { useEffect } from "react";
import { applyDisplayPrefs } from "../../../../../lib/display-prefs";
import { PreferencesFrame, Switch, usePreferences } from "../preferences";

const modes = [["SYSTEM", "Hệ thống"], ["LIGHT", "Sáng"], ["DARK", "Tối"]] as const;
const sizes = [14, 16, 18, 20, 24] as const;

// Same storage as ThemeToggle; SYSTEM clears the override so prefers-color-scheme applies.
function applyTheme(mode: string) {
  const root = document.documentElement;
  try {
    if (mode === "SYSTEM") { delete root.dataset.theme; localStorage.removeItem("signvoice-theme"); }
    else { root.dataset.theme = mode.toLowerCase(); localStorage.setItem("signvoice-theme", mode.toLowerCase()); }
    window.dispatchEvent(new Event("signvoice:theme-change"));
  } catch { /* The current page still updates. */ }
}

export function AppearancePanel() {
  const state = usePreferences();
  const { data, saving, save } = state;

  useEffect(() => {
    if (data) applyDisplayPrefs(data.fontSize, data.highContrast);
  }, [data]);

  return <PreferencesFrame state={state}>
    {data && <>
      <div className="account-field-group">
        <span className="account-field-label">Chủ đề</span>
        <fieldset className="account-segmented" aria-label="Chủ đề">
          {modes.map(([mode, label]) => <button key={mode} type="button" className="account-segment" aria-pressed={data.theme === mode} disabled={saving}
            onClick={() => void save({ theme: mode }).then((ok) => ok && applyTheme(mode))}>{label}</button>)}
        </fieldset>
      </div>
      <div className="account-field-group">
        <div className="account-slider-head">
          <span className="account-field-label">Cỡ chữ</span>
          <span className="account-slider-value">{Math.round(data.fontSize)}px ({Math.round(data.fontSize / 16 * 100)}%)</span>
        </div>
        <fieldset className="account-size-grid" aria-label="Cỡ chữ">
          {sizes.map((size) => <button key={size} type="button" className="account-size-btn" title={`${size}px`} aria-pressed={Math.round(data.fontSize) === size} disabled={saving}
            onClick={() => void save({ fontSize: size }).then((ok) => ok && applyDisplayPrefs(size, data.highContrast))}>{size}</button>)}
        </fieldset>
      </div>
      <div className="account-row-divider">
        <Switch id="high-contrast" label="Tương phản cao" checked={data.highContrast} disabled={saving}
          change={(highContrast) => void save({ highContrast }).then((ok) => ok && applyDisplayPrefs(data.fontSize, highContrast))} />
      </div>
      <p className="account-hint-note">Áp dụng ngay và đồng bộ theo tài khoản.</p>
    </>}
  </PreferencesFrame>;
}

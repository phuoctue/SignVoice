"use client";

import { useEffect } from "react";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { applyDisplayPrefs } from "../../../../../lib/display-prefs";
import { PreferencesFrame, Switch, usePreferences } from "../preferences";

const modes = [["SYSTEM", "Hệ thống"], ["LIGHT", "Sáng"], ["DARK", "Tối"]] as const;
const sizes = [14, 16, 18, 20, 22, 24];

// Same storage as ThemeToggle; SYSTEM clears the override so prefers-color-scheme applies.
function applyTheme(mode: string) {
  const root = document.documentElement;
  try {
    if (mode === "SYSTEM") { delete root.dataset.theme; localStorage.removeItem("signvoice-theme"); }
    else { root.dataset.theme = mode.toLowerCase(); localStorage.setItem("signvoice-theme", mode.toLowerCase()); }
    window.dispatchEvent(new Event("signvoice:theme-change"));
  } catch { /* The current page still updates. */ }
}

export default function AppearancePage() {
  const state = usePreferences();
  const { data, saving, save } = state;

  useEffect(() => {
    if (data) applyDisplayPrefs(data.fontSize, data.highContrast);
  }, [data]);

  return <PreferencesFrame state={state}>
    <AppHeaderContent title="Giao diện & Trợ năng" />
    {data && <>
      <h2>Cá nhân hóa giao diện</h2>
      <fieldset className="account-chips" aria-label="Chủ đề">
        {modes.map(([mode, label]) => <button key={mode} type="button" className="account-chip" aria-pressed={data.theme === mode} disabled={saving}
          onClick={() => void save({ theme: mode }).then((ok) => ok && applyTheme(mode))}>{label}</button>)}
      </fieldset>
      <p>Cỡ chữ: <strong>{Math.round(data.fontSize)}px</strong> ({Math.round(data.fontSize / 16 * 100)}%)</p>
      <fieldset className="account-chips" aria-label="Cỡ chữ">
        {sizes.map((size) => <button key={size} type="button" className="account-chip" title={`${size}px`} aria-pressed={Math.round(data.fontSize) === size} disabled={saving}
          onClick={() => void save({ fontSize: size }).then((ok) => ok && applyDisplayPrefs(size, data.highContrast))}>{size}</button>)}
      </fieldset>
      <Switch id="high-contrast" label="Tương phản cao" checked={data.highContrast} disabled={saving}
        change={(highContrast) => void save({ highContrast }).then((ok) => ok && applyDisplayPrefs(data.fontSize, highContrast))} />
      <p className="account-notice">Chủ đề được áp dụng toàn web; cỡ chữ (áp dụng cho nội dung chính trong ứng dụng) và tương phản cao được áp dụng ngay và đồng bộ với tài khoản SignVoice của bạn.</p>
    </>}
  </PreferencesFrame>;
}

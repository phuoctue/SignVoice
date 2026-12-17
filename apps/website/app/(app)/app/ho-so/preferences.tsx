"use client";
import { useT } from "../../../../lib/i18n/client";


import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { record } from "../../../../lib/auth-session";
import { decodeDisplayPrefs } from "../../../../lib/display-prefs";
import { parseLocale } from "../../../../lib/i18n/types";
import { notify } from "../../../../lib/notify";
import { LearningError } from "../tu-dien/learn-controls";
import { useLearningPage } from "../tu-dien/use-learning-page";
import { AccountLoading, decodeProfile } from "./account-ui";

const themes = new Set(["LIGHT", "DARK", "SYSTEM"]);
const num = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && value >= min && value <= max ? value : fallback;

export function decodePreferences(value: unknown) {
  const row = record(value);
  if (!row) return;
  const rawMode = typeof row.themeMode === "string" ? row.themeMode : row.theme;
  return {
    theme: typeof rawMode === "string" && themes.has(rawMode) ? rawMode : "SYSTEM",
    themeKey: typeof row.themeKey === "string" && row.themeKey.trim() ? row.themeKey.trim() : "default",
    backgroundMotion: row.backgroundMotion !== false,
    language: parseLocale(row.language),
    ...decodeDisplayPrefs(row),
    speed: num(row.speechSpeed, 0.5, 2, 1), pitch: num(row.speechPitch, 0.5, 2, 1), autoSpeak: row.autoSpeak === true,
  };
}

export function usePreferences() {
  const t = useT("app");
  const { request } = useAppAccount();
  const profile = useLearningPage("/api/v1/users/profile", decodeProfile);
  const page = useLearningPage("/api/v1/users/settings", decodePreferences);
  const [saved, setSaved] = useState<ReturnType<typeof decodePreferences>>();
  const [saving, setSaving] = useState(false);
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  async function save(changes: Record<string, unknown>) {
    if (action.current) return false;
    const controller = new AbortController();
    action.current = controller;
    setSaving(true);
    try {
      const updated = await request("/api/v1/users/settings", decodePreferences, { method: "PATCH", body: changes, signal: controller.signal });
      if (!controller.signal.aborted) setSaved(updated);
      return true;
    } catch {
      if (!controller.signal.aborted) notify.error(t("unableToSaveSettings"));
      return false;
    } finally {
      if (!controller.signal.aborted) { action.current = null; setSaving(false); }
    }
  }
  return { ...page, data: saved ?? page.data, guest: profile.data?.isGuest === true, saving, save };
}

export function PreferencesFrame({ state, children }: { state: ReturnType<typeof usePreferences>; children: ReactNode }) {
  const t = useT("app");
  return <div className="account-prefs">
    {(state.busy || state.saving) && <AccountLoading />}
    {state.failed && <LearningError message={t("unableToLoadSettingsPleaseTryAgain")} retry={state.reload} />}
    {state.guest && <p className="account-notice">{t("youAreUsingAGuestAccountThese")}</p>}
    {state.data && children}
  </div>;
}

export function Switch({ id, label, hint, checked, disabled, change }: {
  id: string; label: string; hint?: string; checked: boolean; disabled: boolean; change: (value: boolean) => void;
}) {
  return <div className="account-switch-row">
    <label htmlFor={id}>{label}{hint && <small id={`${id}-help`}>{hint}</small>}</label>
    <input type="checkbox" role="switch" id={id} aria-describedby={hint ? `${id}-help` : undefined} disabled={disabled}
      checked={checked} aria-checked={checked} onChange={(event) => change(event.currentTarget.checked)} />
  </div>;
}

"use client";

import { useEffect } from "react";
import { useAppAccount } from "./app-session-guard";
import { useLocalePreferences } from "../lib/i18n/client";
import { readSessionHints, record } from "../lib/auth-session";

export function AccountLocaleSync() {
  const { id, isGuest, request } = useAppAccount();
  const { bindAccount } = useLocalePreferences();
  useEffect(() => {
    if (isGuest) return;
    let active = true;
    const unbind = bindAccount({
      id: id ?? "",
      read: () => request("/api/v1/users/settings", record),
      save: language => request("/api/v1/users/settings", record, { method: "PATCH", body: { language } }),
      isCurrent: () => {
        try { return active && readSessionHints(window.localStorage).id === JSON.stringify(id); }
        catch { return false; }
      },
    });
    return () => { active = false; unbind(); };
  }, [id, isGuest, request, bindAccount]);
  return null;
}

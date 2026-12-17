"use client";

import { useEffect } from "react";
import { record } from "../lib/auth-session";
import { ApiError } from "../lib/app-session";
import { persistAccountThemeSettings } from "../lib/themes";
import { useAppAccount } from "./app-session-guard";
import { useOptionalThemeAppearance } from "./theme-provider";

export function AccountThemeSync() {
  const { id, isGuest, request } = useAppAccount();
  const theme = useOptionalThemeAppearance();
  const bindAccountSaver = theme?.bindAccountSaver;

  useEffect(() => {
    if (!bindAccountSaver || isGuest || !id) return;
    return bindAccountSaver({
      accountId: id,
      isSignedIn: true,
      save: (prefs, patch) =>
        persistAccountThemeSettings(
          (body) => request("/api/v1/users/settings", record, { method: "PATCH", body }),
          prefs,
          patch,
          (err) => err instanceof ApiError && err.status === 400,
        ),
    });
  }, [bindAccountSaver, id, isGuest, request]);

  return null;
}

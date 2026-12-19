"use client";

import { useLayoutEffect } from "react";
import { record } from "../lib/auth-session";
import { ApiError } from "../lib/app-session";
import { persistAccountThemeSettings } from "../lib/themes";
import { useAppAccount } from "./app-session-guard";
import { useOptionalThemeAppearance } from "./theme-provider";

export function AccountThemeSync({ restorePrefs }: { restorePrefs: () => void }) {
  const { id, isGuest, request } = useAppAccount();
  const theme = useOptionalThemeAppearance();
  const bindAccountSaver = theme?.bindAccountSaver;

  useLayoutEffect(() => {
    if (!bindAccountSaver || isGuest || !id) return;
    const unbind = bindAccountSaver({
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
    restorePrefs();
    return unbind;
  }, [bindAccountSaver, id, isGuest, request, restorePrefs]);

  return null;
}

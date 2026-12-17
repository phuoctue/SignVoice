"use client";

import { useEffect } from "react";
import { record } from "../lib/auth-session";
import { ApiError } from "../lib/app-session";
import { useAppAccount } from "./app-session-guard";
import { useOptionalThemeAppearance } from "./theme-provider";

export function AccountThemeSync() {
  const { id, isGuest, request } = useAppAccount();
  const theme = useOptionalThemeAppearance();

  useEffect(() => {
    if (!theme || isGuest || !id) return;
    return theme.bindAccountSaver({
      isSignedIn: true,
      save: async (prefs) => {
        try {
          await request("/api/v1/users/settings", record, {
            method: "PATCH",
            body: {
              theme: prefs.themeMode,
              themeMode: prefs.themeMode,
              themeKey: prefs.themeKey,
              backgroundMotion: prefs.backgroundMotion,
            },
          });
          return true;
        } catch (err) {
          // If the backend has not yet deployed the extended settings fields, still persist mode cleanly.
          if (err instanceof ApiError && err.status === 400) {
            try {
              await request("/api/v1/users/settings", record, {
                method: "PATCH",
                body: { theme: prefs.themeMode },
              });
              return true;
            } catch {
              return false;
            }
          }
          return false;
        }
      },
    });
  }, [theme, id, isGuest, request]);

  return null;
}

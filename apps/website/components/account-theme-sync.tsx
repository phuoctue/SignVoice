"use client";

import { useLayoutEffect } from "react";
import { accountThemeSaver } from "../lib/account-theme";
import { useAppAccount } from "./app-session-guard";
import { useOptionalThemeAppearance } from "./theme-provider";

export function AccountThemeSync({ restorePrefs }: { restorePrefs: () => void }) {
  const { id, isGuest, request } = useAppAccount();
  const theme = useOptionalThemeAppearance();
  const bindAccountSaver = theme?.bindAccountSaver;

  useLayoutEffect(() => {
    if (!bindAccountSaver || isGuest || !id) return;
    const unbind = bindAccountSaver(accountThemeSaver(id, request));
    restorePrefs();
    return unbind;
  }, [bindAccountSaver, id, isGuest, request, restorePrefs]);

  return null;
}

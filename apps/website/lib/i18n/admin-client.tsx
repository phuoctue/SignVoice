"use client";

import { NextIntlClientProvider, useLocale, useMessages } from "next-intl";
import { type ReactNode, useMemo } from "react";
import type vi from "../../messages/vi/admin";
import { type AdminTranslate, translateAdminLabel } from "./admin-label";
import { useT } from "./client";

export function AdminProvider({ messages, children }: { messages: typeof vi; children: ReactNode }) {
  const parent = useMessages();
  const locale = useLocale();
  return <NextIntlClientProvider locale={locale} messages={{ ...parent, admin: messages }} timeZone="Asia/Ho_Chi_Minh">
    {children}
  </NextIntlClientProvider>;
}

export function useAdminCopy() {
  const t = useT("admin") as AdminTranslate;
  const locale = useLocale();
  return useMemo(() => {
    function label(value: string): string;
    function label(value: string | null | undefined): string | undefined;
    function label(value: string | null | undefined) { return value == null ? undefined : translateAdminLabel(t, value); }
    return { t, locale, label };
  }, [t, locale]);
}

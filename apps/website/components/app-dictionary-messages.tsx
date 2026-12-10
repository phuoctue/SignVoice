"use client";

import { NextIntlClientProvider, useLocale, useMessages } from "next-intl";
import type { ReactNode } from "react";
import type appDictionary from "../messages/vi/appDictionary";

/** Adds the appDictionary catalog to the messages already supplied by the parent layout. */
export function AppDictionaryMessages({ messages, children }: { messages: typeof appDictionary; children: ReactNode }) {
  const locale = useLocale();
  const parent = useMessages();
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ ...parent, appDictionary: messages } as never}
      timeZone="Asia/Ho_Chi_Minh"
    >
      {children}
    </NextIntlClientProvider>
  );
}

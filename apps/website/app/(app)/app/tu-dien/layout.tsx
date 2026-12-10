import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { getLocale, getMessages } from "../../../../lib/i18n/server";

export default async function AppDictionaryLayout({ children }: { children: ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ shell: messages.shell, dictionary: messages.dictionary }}
      timeZone="Asia/Ho_Chi_Minh"
    >
      {children}
    </NextIntlClientProvider>
  );
}

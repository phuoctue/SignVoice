import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { getAppMessages, getLocale, getMessages } from "../../../../lib/i18n/server";

export default async function AppDictionaryLayout({ children }: { children: ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  const appMessages = await getAppMessages(locale);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ shell: messages.shell, dictionary: messages.dictionary, ...appMessages }}
      timeZone="Asia/Ho_Chi_Minh"
    >
      {children}
    </NextIntlClientProvider>
  );
}

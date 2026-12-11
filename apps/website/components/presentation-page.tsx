import { NextIntlClientProvider } from "next-intl";
import { getAppDictionaryMessages, getLocale, getMessages } from "../lib/i18n/server";
import { localePath } from "../lib/i18n/types";
import type { PresentationSource } from "../lib/presentation-data";
import { Presentation } from "./presentation";

export async function PresentationPage({ source, backHref, href, follow = false, sign, quiz = false }: { source: PresentationSource; backHref: string; href: string; follow?: boolean; sign?: string; quiz?: boolean }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  const appDictionary = await getAppDictionaryMessages(locale);
  return <NextIntlClientProvider locale={locale} messages={{ dictionary: messages.dictionary, appDictionary }} timeZone="Asia/Ho_Chi_Minh">
    <Presentation source={source} backHref={localePath(backHref, locale)} href={href} follow={follow} sign={sign} quiz={quiz} />
    <noscript><p>{appDictionary.publicSharedNoScript}</p><a href={localePath(backHref, locale)}>{appDictionary.presentExit}</a></noscript>
  </NextIntlClientProvider>;
}

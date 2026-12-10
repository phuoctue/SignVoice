import type { ReactNode } from "react";
import { AppDictionaryMessages } from "../../components/app-dictionary-messages";
import { getAppDictionaryMessages, getLocale } from "./server";

/** Loads the appDictionary catalog only for in-app dictionary browse, favorites, and collections routes. */
export default async function AppDictionarySectionLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await getAppDictionaryMessages(locale);
  return <AppDictionaryMessages messages={messages}>{children}</AppDictionaryMessages>;
}

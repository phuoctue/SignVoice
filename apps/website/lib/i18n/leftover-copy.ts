import { createTranslator } from "use-intl/core";
import viCommunication from "../../messages/vi/communication.ts";
import enCommunication from "../../messages/en/communication.ts";
import viConversation from "../../messages/vi/conversation.ts";
import enConversation from "../../messages/en/conversation.ts";
import type { Locale } from "./types.ts";

const catalogs = {
  communication: { vi: viCommunication, en: enCommunication },
  conversation: { vi: viConversation, en: enConversation },
};

/** Locale-aware copy for decoders and validation shared with Node tests. */
export function leftoverCopy<N extends keyof typeof catalogs>(namespace: N, locale: Locale = "vi") {
  return createTranslator({ locale, messages: catalogs[namespace][locale] } as never) as unknown as
    (key: keyof (typeof catalogs)[N]["vi"], values?: Record<string, string | number>) => string;
}

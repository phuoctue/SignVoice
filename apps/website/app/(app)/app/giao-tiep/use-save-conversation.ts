import { useLocale } from "next-intl";
import { appErrorMessage } from "../../../../lib/i18n/errors";
import { useT } from "../../../../lib/i18n/client";
import { localePath } from "../../../../lib/i18n/types";
import { useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { guestConvertPath } from "../../../../lib/app-routes";
import { notify } from "../../../../lib/notify";
import { type ConversationDirection, decodeConversation } from "../hoi-thoai/conversation-data";

export function useSaveConversation(direction: ConversationDirection, languages?: { signLanguage: "asl" | "vsl"; voiceLanguage: "vi" | "en" }) {
  const c = useT("communication");
  const locale = useLocale();
  const { isGuest, request } = useAppAccount();
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string>();

  async function save(content: string): Promise<boolean> {
    if (isGuest) {
      // Leaving the camera screen needs a new document.
      window.location.assign(localePath(guestConvertPath, locale));
      return false;
    }
    if (saving) return false;
    setSaving(true);
    try {
      const saved = await request("/api/v1/conversations", (raw) => decodeConversation(raw), { method: "POST", body: { content, direction, ...languages } });
      setSavedId(saved.id);
      notify.success(c("savedToConversationHistory"));
      return true;
    } catch (error) {
      notify.error(appErrorMessage(error, locale));
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { save, saving, savedId, forget: () => setSavedId(undefined) };
}

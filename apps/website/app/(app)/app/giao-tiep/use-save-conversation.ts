import { useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { guestConvertPath } from "../../../../lib/app-routes";
import { notify } from "../../../../lib/notify";
import { type ConversationDirection, decodeConversation } from "../hoi-thoai/conversation-data";

export function useSaveConversation(direction: ConversationDirection) {
  const { isGuest, request } = useAppAccount();
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string>();

  async function save(content: string) {
    if (isGuest) {
      // Leaving the camera screen needs a new document.
      window.location.assign(guestConvertPath);
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const saved = await request("/api/v1/conversations", (raw) => decodeConversation(raw), { method: "POST", body: { content, direction } });
      setSavedId(saved.id);
      notify.success("Đã lưu vào lịch sử hội thoại.");
    } catch {
      notify.error("Không lưu được hội thoại.");
    } finally {
      setSaving(false);
    }
  }

  return { save, saving, savedId, forget: () => setSavedId(undefined) };
}

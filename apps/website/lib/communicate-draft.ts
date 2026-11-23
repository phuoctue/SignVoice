const draftKey = "signvoice.communicate.draft";

export function readCommunicateDraft(accountId: string | null): string {
  try {
    const saved = window.sessionStorage.getItem(draftKey);
    if (saved === null) return "";
    const prefix = `${accountId}:`;
    if (accountId && saved.startsWith(prefix)) return saved.slice(prefix.length);
    window.sessionStorage.removeItem(draftKey);
  } catch { /* The draft remains unavailable when storage is blocked. */ }
  return "";
}

export function writeCommunicateDraft(accountId: string | null, text: string) {
  try {
    if (accountId && text) window.sessionStorage.setItem(draftKey, `${accountId}:${text}`);
    else window.sessionStorage.removeItem(draftKey);
  } catch { /* Draft persistence is best effort. */ }
}

let pendingEntry: string | undefined;

export function rememberCollectionOrigin(entryId: string) {
  pendingEntry = entryId;
}

export function markCollectionPicker(entryId: string) {
  if (pendingEntry !== entryId) return;
  pendingEntry = undefined;
  // Store provenance on the picker entry so reload and Forward preserve it.
  window.history.replaceState({ ...window.history.state, signVoiceCollectionOrigin: entryId }, "");
}

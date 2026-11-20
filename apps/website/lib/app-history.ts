export function purgeAppHistory(destination: string) {
  try {
    window.history.replaceState(null, "", destination);
    // As in Flutter, a push truncates Forward; Back returns to the replaced entry.
    window.history.pushState({ signedOut: true }, "", destination);
  } catch {
    window.location.replace(destination);
    return;
  }
  const fallback = window.setTimeout(() => window.location.reload(), 1500);
  window.addEventListener("popstate", (event) => {
    event.stopImmediatePropagation();
    window.clearTimeout(fallback);
    window.location.reload();
  }, { capture: true, once: true });
  window.history.back();
}

(() => {
  const key = "signvoice.logout-rewind";
  const path = location.pathname;
  const login = new URL(location.href);
  login.search = "";
  login.hash = "/login";
  let rewinding = false;

  function pending() {
    try { return sessionStorage.getItem(key) === path; } catch { return false; }
  }

  function replaceWithLogin() {
    rewinding = false;
    try { sessionStorage.removeItem(key); } catch {}
    history.replaceState(null, "", login);
  }

  function hideApp() {
    document.documentElement.style.display = "none";
  }

  function reloadLogin() {
    try { replaceWithLogin(); } catch { location.replace(login); }
    location.reload();
  }

  function clearSignedInEntries() {
    hideApp();
    try {
      replaceWithLogin();
      // A push discards the forward list. Return to the first login entry so Back exits.
      history.pushState({ signedOut: true }, "", login);
    } catch {
      reloadLogin();
      return;
    }
    const fallback = setTimeout(() => location.reload(), 1500);
    window.addEventListener("popstate", event => {
      event.stopImmediatePropagation();
      clearTimeout(fallback);
      location.reload();
    }, { capture: true, once: true });
    history.back();
  }

  // A refreshed Flutter route may rewind across documents as well as hashes.
  if (pending()) clearSignedInEntries();
  window.addEventListener("popstate", event => {
    if (!rewinding) return;
    event.stopImmediatePropagation();
    clearSignedInEntries();
  }, { capture: true });

  window.signvoiceFinishLogout = () => {
    hideApp();
    // Flutter's MultiEntriesBrowserHistory numbers entries from its first route.
    const depth = history.state?.serialCount;
    if (depth === 0) {
      clearSignedInEntries();
    } else if (Number.isSafeInteger(depth) && depth > 0 && depth < history.length) {
      rewinding = true;
      try { sessionStorage.setItem(key, path); } catch {}
      try {
        history.go(-depth);
        setTimeout(() => { if (rewinding) reloadLogin(); }, 1500);
      } catch {
        reloadLogin();
      }
    } else {
      // The router checks any older entries when the SDK no longer provides a depth.
      reloadLogin();
    }
  };

  // Keep the stored snapshot covered until a fresh Flutter boot restores auth.
  window.addEventListener("pagehide", hideApp);
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    hideApp();
    if (pending()) clearSignedInEntries();
    else location.reload();
  });
})();

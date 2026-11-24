/** Runs work that the first screen does not need, after startup has settled. Returns a cancel function. */
export function onIdle(run: () => void) {
  const timer = window.setTimeout(() => {
    // Safari has no requestIdleCallback.
    if ("requestIdleCallback" in window) window.requestIdleCallback(run);
    else run();
  }, 3000);
  return () => window.clearTimeout(timer);
}

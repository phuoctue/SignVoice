type Store = Pick<Storage, "getItem" | "setItem">;
export const onboardingEvent = "signvoice:first-run";
export const onboardingKey = (id: string) => `signvoice.first-run.v1:${id}`;

export type FirstRunCloseReason = "complete" | "skip";
export type FirstRunNextAction = "navigate" | "banner" | "none";

export type StarterTopicOption = {
  id: string;
  name: string;
  wordCount: number;
};

export function needsOnboarding(store: Store, id: string) {
  return store.getItem(onboardingKey(id)) === "pending";
}

/** Only a confirmed registration may opt an account in; missing data means returning. */
export function markNewAccount(store: Store, user: unknown) {
  if (!user || typeof user !== "object") return;
  const account = user as Record<string, unknown>;
  const id = account._id ?? account.id;
  if (typeof id === "string" && id && account.isGuest !== true && store.getItem(onboardingKey(id)) === null) {
    store.setItem(onboardingKey(id), "pending");
  }
}

export function finishOnboarding(store: Store, id: string) {
  store.setItem(onboardingKey(id), "done");
}

/** Opens the guide for the given account even when localStorage is blocked. */
export function requestOpenOnboarding(id: string) {
  if (!id || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(onboardingKey(id), "pending");
  } catch {
    /* In-memory CustomEvent still opens the guide when storage is blocked. */
  }
  window.dispatchEvent(new CustomEvent(onboardingEvent, { detail: { id, force: true } }));
}

export function isLearningEntryPath(pathname: string) {
  return pathname === "/app/tu-dien" || pathname.startsWith("/app/tu-dien/chu-de/");
}

export function resolveFirstRunNextAction(
  reason: FirstRunCloseReason,
  pathname: string,
): FirstRunNextAction {
  if (isLearningEntryPath(pathname)) return "none";
  if (reason === "complete" && pathname === "/app") return "navigate";
  return "banner";
}

export function pickStarterTopic(
  items: readonly { id: string; name: string; wordCount: number; enrolled?: boolean }[],
): StarterTopicOption | null {
  const published = items.filter((item) => item.id && item.name.trim() && item.wordCount > 0);
  const chosen = published.find((item) => item.enrolled !== true) ?? published[0];
  return chosen ? { id: chosen.id, name: chosen.name.trim(), wordCount: chosen.wordCount } : null;
}

export function resolveHomeReviewMode<
  M extends "due" | "caught_up" | "new_learner" | "unknown",
  Q extends "degraded" | "due" | "limit_reached" | "caught_up",
>(
  modelMode: M | undefined,
  queueMode: Q | undefined,
  reviewUnknown: boolean,
): "due" | "caught_up" | "new_learner" | "unknown" {
  const fallbackMode = queueMode
    ? queueMode === "due"
      ? "due"
      : queueMode === "degraded"
        ? (modelMode ?? "unknown")
        : queueMode === "limit_reached"
          ? "caught_up"
          : modelMode === "new_learner"
            ? "new_learner"
            : "caught_up"
    : (modelMode ?? "unknown");
  return reviewUnknown && fallbackMode !== "due" ? "unknown" : fallbackMode;
}

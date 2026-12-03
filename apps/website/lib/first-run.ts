type Store = Pick<Storage, "getItem" | "setItem">;
export const onboardingEvent = "signvoice:first-run";
export const onboardingKey = (id: string) => `signvoice.first-run.v1:${id}`;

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

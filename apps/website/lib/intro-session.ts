export const INTRO_KEYS = {
  home: "signvoice:intro:home",
  login: "signvoice:intro:login",
} as const;

export const INTRO_TIMINGS = {
  assemblyMs: 1400,
  holdMs: 350,
  wordmarkStartMs: 1750,
  wordmarkMs: 900,
  taglineStartMs: 2120,
  taglineStaggerMs: 40,
  taglineHoldMs: 350,
  flipStartMs: 3000,
  flipDurationMs: 800,
  veilFadeMs: 280,
  revealSettleMs: 920,
  maxBlockMs: 4250,
  fallbackSeconds: 9,
  handoffMs: 1200,
  handoffMinMs: 750,
  handoffReducedMs: 280,
} as const;

export type IntroScope = keyof typeof INTRO_KEYS;

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/^\/en(?=\/|$)/, "").replace(/\/+$/, "");
  return trimmed || "/";
}

export function resolveIntroScope(pathname: string): IntroScope | null {
  const normalized = normalizePathname(pathname);
  if (normalized === "/") return "home";
  if (normalized === "/dang-nhap") return "login";
  return null;
}

export function isOAuthCallbackSearch(search: string | undefined): boolean {
  return /[?&]oauth=/.test(search ?? "");
}

export function shouldPlayLoginHandoff(
  pathname: string,
  hasSession: boolean,
  search?: string,
): boolean {
  return resolveIntroScope(pathname) === "login" && hasSession && !isOAuthCallbackSearch(search);
}

export function shouldPlayIntro(
  scope: IntroScope,
  storage: Pick<Storage, "getItem"> | null | undefined,
  reduceMotion: boolean,
): boolean {
  if (reduceMotion || !storage) return false;
  try {
    return storage.getItem(INTRO_KEYS[scope]) !== "1";
  } catch {
    return false;
  }
}

export function markIntroSeen(
  scope: IntroScope,
  storage: Pick<Storage, "setItem"> | null | undefined,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(INTRO_KEYS[scope], "1");
    return true;
  } catch {
    return false;
  }
}

export function consumeIntroForPath(
  pathname: string,
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined,
  reduceMotion: boolean,
): IntroScope | null {
  const scope = resolveIntroScope(pathname);
  if (!scope || !shouldPlayIntro(scope, storage, reduceMotion)) return null;
  markIntroSeen(scope, storage);
  return scope;
}

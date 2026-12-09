export const INTRO_KEYS = {
  home: "signvoice:intro:home",
  login: "signvoice:intro:login",
} as const;

export type IntroScope = keyof typeof INTRO_KEYS;

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

export function resolveIntroScope(pathname: string): IntroScope | null {
  const normalized = normalizePathname(pathname);
  if (normalized === "/") return "home";
  if (normalized === "/dang-nhap") return "login";
  return null;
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

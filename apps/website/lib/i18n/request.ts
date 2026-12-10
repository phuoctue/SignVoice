import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { LOCALE_KEY, parseLocale } from "./types.ts";

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = parseLocale((await requestLocale) ?? (await cookies()).get(LOCALE_KEY)?.value);
  // Load only the namespaces shipped so far (shell, landing, auth, dictionary); later phases add their own subsets.
  const [shell, landing, auth, dictionary] = await Promise.all([
    import(`../../messages/${locale}/shell.ts`).then((m) => m.default),
    import(`../../messages/${locale}/landing.ts`).then((m) => m.default),
    import(`../../messages/${locale}/auth.ts`).then((m) => m.default),
    import(`../../messages/${locale}/dictionary.ts`).then((m) => m.default),
  ]);
  return { locale, messages: { shell, landing, auth, dictionary }, timeZone: "Asia/Ho_Chi_Minh" };
});

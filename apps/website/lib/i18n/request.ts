import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { LOCALE_KEY, parseLocale } from "./types.ts";

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = parseLocale((await requestLocale) ?? (await cookies()).get(LOCALE_KEY)?.value);
  const [shell, dictionary] = await Promise.all([
    import(`../../messages/${locale}/shell.ts`).then(m => m.default),
    import(`../../messages/${locale}/dictionary.ts`).then(m => m.default),
  ]);
  return { locale, messages: { shell, dictionary }, timeZone: "Asia/Ho_Chi_Minh" };
});

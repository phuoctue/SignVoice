import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { LOCALE_KEY, parseLocale } from "./types.ts";

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = parseLocale((await requestLocale) ?? (await cookies()).get(LOCALE_KEY)?.value);
  // Load only the namespace shipped by this phase; later pages add their own subsets.
  const shell = (await import(`../../messages/${locale}/shell.ts`)).default;
  return { locale, messages: { shell }, timeZone: "Asia/Ho_Chi_Minh" };
});

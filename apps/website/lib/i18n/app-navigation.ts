"use client";

import { useLocale } from "next-intl";
import { usePathname as useNextPathname, useRouter as useNextRouter } from "next/navigation";
import { useMemo } from "react";
import { localePath, unprefixedPath } from "./types";

export function usePathname() {
  return unprefixedPath(useNextPathname());
}

/** Internal app navigation keeps the current URL locale, including untranslated screens. */
export function useRouter() {
  const router = useNextRouter();
  const locale = useLocale();
  return useMemo(() => ({
    ...router,
    push: (href: string, options?: Parameters<typeof router.push>[1]) => router.push(localePath(href, locale), options),
    replace: (href: string, options?: Parameters<typeof router.replace>[1]) => router.replace(localePath(href, locale), options),
  }), [router, locale]);
}

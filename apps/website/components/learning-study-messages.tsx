"use client";

import { NextIntlClientProvider, useLocale, useMessages } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import type learningStudy from "../messages/vi/learningStudy";

type Catalog = typeof learningStudy;

/**
 * Adds the learningStudy catalog to the parent messages. Server layouts pass it in; client-only
 * screens that can render outside those layouts (onboarding, shared practice) load it on demand.
 */
export function LearningStudyMessages({ messages, children }: { messages?: Catalog; children: ReactNode }) {
  const locale = useLocale();
  const parent = useMessages();
  const [loaded, setLoaded] = useState<Catalog | null>(null);
  const inherited = messages ?? (parent as { learningStudy?: Catalog }).learningStudy;
  useEffect(() => {
    if (inherited) return;
    let active = true;
    void import(`../messages/${locale}/learningStudy.ts`).then(module => { if (active) setLoaded(module.default); });
    return () => { active = false; };
  }, [inherited, locale]);
  const catalog = inherited ?? loaded;
  if (!catalog) return null;
  if (inherited && !messages) return <>{children}</>;
  return <NextIntlClientProvider locale={locale} messages={{ ...parent, learningStudy: catalog } as never} timeZone="Asia/Ho_Chi_Minh">{children}</NextIntlClientProvider>;
}

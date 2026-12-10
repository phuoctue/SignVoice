"use client";

import { NextIntlClientProvider, useLocale, useMessages } from "next-intl";
import { type ReactNode, useMemo } from "react";
import type vi from "../../messages/vi/learningReview.ts";
import { useT } from "./client";
import type { ReviewCopy, ReviewKey } from "./learning-review.ts";
import "./learning-review.css";
import type { Locale } from "./types.ts";

/** Adds the learningReview catalog to the messages already supplied by the parent layout. */
export function LearningReviewProvider({ messages, children }: { messages: typeof vi; children: ReactNode }) {
  const parent = useMessages();
  const locale = useLocale();
  return <NextIntlClientProvider locale={locale} messages={{ ...parent, learningReview: messages }} timeZone="Asia/Ho_Chi_Minh">
    {children}
  </NextIntlClientProvider>;
}

type RichValue = string | number | ((chunks: ReactNode) => ReactNode);
export type ReviewCopyUI = ReviewCopy & { t: ReviewCopy["t"] & { rich: (key: ReviewKey, values?: Record<string, RichValue>) => ReactNode } };

export function useReviewCopy(): ReviewCopyUI {
  const t = useT("learningReview");
  const locale = useLocale() as Locale;
  return useMemo(() => ({ locale, t: t as unknown as ReviewCopyUI["t"] }), [locale, t]);
}

/** Vietnamese content stays Vietnamese inside English sentences. */
export const viTag = (chunks: ReactNode) => <span lang="vi">{chunks}</span>;
export const strongTag = (chunks: ReactNode) => <strong>{chunks}</strong>;

export function useTabLabels() {
  const { t } = useReviewCopy();
  return useMemo(() => ({
    nav: t("tabsLabel"), secondary: t("tabsSecondary"), explore: t("tabExplore"), studying: t("tabStudying"),
    collections: t("tabCollections"), progress: t("tabProgress"), history: t("tabHistory"),
  }), [t]);
}

export function usePagerLabels(page: number, pages: number) {
  const { t } = useReviewCopy();
  return useMemo(() => ({
    nav: t("pagerLabel"), previous: t("pagerPrev"), next: t("pagerNext"), page: t("pagerPage", { page, pages }),
  }), [t, page, pages]);
}

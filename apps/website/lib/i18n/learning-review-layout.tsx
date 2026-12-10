import type { ReactNode } from "react";
import { LearningReviewProvider } from "./learning-review-client";
import { getLocale } from "./server";

/** Loads the learningReview catalog only for review, notebook, progress and history routes. */
export default async function LearningReviewLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await import(`../../messages/${locale}/learningReview.ts`).then(module => module.default);
  return <LearningReviewProvider messages={messages}>{children}</LearningReviewProvider>;
}

"use client";

import type {MeaningEn} from "@signvoice/api-client/dictionary-meaning";
import {useReviewCopy} from "../lib/i18n/learning-review-client";

export function ReviewWordMeaning({meaning}: {meaning?: MeaningEn}) {
  const {locale, t} = useReviewCopy();
  if (locale !== "en") return null;
  return <p lang="en" data-testid="review-english-meaning">
    {meaning?.status === "APPROVED" ? `${t("englishMeaningLabel")}: ${meaning.text}` : t("englishMeaningUnavailable")}
  </p>;
}

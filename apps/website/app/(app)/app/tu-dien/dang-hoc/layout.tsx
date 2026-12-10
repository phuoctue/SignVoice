import type { ReactNode } from "react";
import { LearningStudyMessages } from "../../../../../components/learning-study-messages";
import { getLearningStudyMessages, getLocale } from "../../../../../lib/i18n/server";

export default async function StudyingLayout({ children }: { children: ReactNode }) {
  return <LearningStudyMessages messages={await getLearningStudyMessages(await getLocale())}>{children}</LearningStudyMessages>;
}

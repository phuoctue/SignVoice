import type { ReactNode } from "react";
import { LearningStudyMessages } from "../../../../../components/learning-study-messages";
import { getLearningStudyMessages, getLocale } from "../../../../../lib/i18n/server";

export default async function TopicLayout({ children }: { children: ReactNode }) {
  return <LearningStudyMessages messages={await getLearningStudyMessages(await getLocale())}>{children}</LearningStudyMessages>;
}

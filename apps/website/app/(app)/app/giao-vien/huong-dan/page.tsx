"use client";

import { TeacherNavigation } from "../../../../../components/teacher-chrome";
import { useT } from "../../../../../lib/i18n/client";

export default function Page() {
  const t = useT("appDictionary");
  return <article className="teacher-workspace teacher-private-guide"><TeacherNavigation />
    <header className="teacher-hero teacher-lesson-header"><div className="teacher-intro"><h1>{t("teacherGuideTitle")}</h1><p className="teacher-hero-subtitle">{t("teacherGuideIntro")}</p></div></header>
    <section><h2>{t("teacherPrepTitle")}</h2><ul>{(["teacherPrepOpen", "teacherPrepVideo", "teacherPrepAnswers", "teacherPrepLink"] as const).map((key) => <li key={key}>{t(key)}</li>)}</ul></section>
    {([ ["teacherGuideShareTitle", "teacherGuideShareBody", "teacherGuideShareNote"], ["teacherGuidePresentTitle", "teacherGuidePresentBody", "teacherGuidePresentNote"], ["teacherGuideGuessTitle", "teacherGuideGuessBody", "teacherGuideGuessNote"], ["teacherGuideCheckTitle", "teacherGuideCheckBody", "teacherGuideAccessBody"], ["teacherGuideLanguageTitle", "teacherGuideRegionalBody", "teacherGuideGrammarBody"] ] as const).map(([title, body, note]) => <section key={title}><h2>{t(title)}</h2><p>{t(body)}</p><p>{t(note)}</p></section>)}
    <p>{t("teacherGuideExpertBody")}</p><p>{t("teacherGuideLimit")}</p>
  </article>;
}

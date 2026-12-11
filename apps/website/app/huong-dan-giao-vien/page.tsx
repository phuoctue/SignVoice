import { ArrowRight, BookOpen, Check, Eye, Monitor, Share2 } from "lucide-react";
import { SiteFrame } from "../../components/ui/site-frame";
import { getAppDictionaryMessages, getLocale } from "../../lib/i18n/server";
import { localePath } from "../../lib/i18n/types";
import "./teacher-guide.css";

export async function generateMetadata() {
  const copy = await getAppDictionaryMessages(await getLocale());
  return { title: `${copy.teacherGuideTitle} | SignVoice`, description: copy.teacherGuideIntro };
}

export default async function TeacherGuide() {
  const locale = await getLocale();
  const copy = await getAppDictionaryMessages(locale);
  const steps = [
    { icon: Share2, title: copy.teacherGuideShareTitle, body: copy.teacherGuideShareBody, note: copy.teacherGuideShareNote },
    { icon: Monitor, title: copy.teacherGuidePresentTitle, body: copy.teacherGuidePresentBody, note: copy.teacherGuidePresentNote },
    { icon: Eye, title: copy.teacherGuideGuessTitle, body: copy.teacherGuideGuessBody, note: copy.teacherGuideGuessNote },
  ];
  return <SiteFrame>
    <article className="teacher-guide wrap">
      <header className="teacher-guide-hero">
        <p className="teacher-guide-eyebrow"><BookOpen size={20} aria-hidden="true" />{copy.teacherGuideEyebrow}</p>
        <h1>{copy.teacherGuideTitle}</h1>
        <p className="teacher-guide-intro">{copy.teacherGuideIntro}</p>
        <div className="teacher-guide-actions">
          <a className="teacher-guide-primary" href={localePath("/app/tu-dien/bo-suu-tap", locale)}>{copy.teacherGuideStart}<ArrowRight size={20} aria-hidden="true" /></a>
          <a href={localePath("/tu-dien", locale)}>{copy.teacherGuideDictionary}</a>
        </div>
      </header>
      <section className="teacher-guide-prep" aria-labelledby="teacher-prep-title">
        <h2 id="teacher-prep-title">{copy.teacherPrepTitle}</h2>
        <ul>{[copy.teacherPrepOpen, copy.teacherPrepVideo, copy.teacherPrepAnswers, copy.teacherPrepLink].map(item =>
          <li key={item}><Check size={20} aria-hidden="true" /><span>{item}</span></li>)}</ul>
      </section>
      <ol className="teacher-guide-steps">
        {steps.map(({ icon: Icon, title, body, note }, index) => <li key={title}>
          <div className="teacher-guide-step-mark" aria-hidden="true"><span>{String(index + 1).padStart(2, "0")}</span><Icon size={24} /></div>
          <div><h2>{title}</h2><p>{body}</p><p className="teacher-guide-note">{note}</p></div>
        </li>)}
      </ol>
      <section className="teacher-guide-check" aria-labelledby="teacher-guide-check-title">
        <Check size={28} aria-hidden="true" />
        <div><h2 id="teacher-guide-check-title">{copy.teacherGuideCheckTitle}</h2><p>{copy.teacherGuideCheckBody}</p><p>{copy.teacherGuideAccessBody}</p></div>
      </section>
      <section className="teacher-guide-language" aria-labelledby="teacher-language-title">
        <h2 id="teacher-language-title">{copy.teacherGuideLanguageTitle}</h2>
        <p>{copy.teacherGuideRegionalBody}</p>
        <p>{copy.teacherGuideGrammarBody}</p>
        <p>{copy.teacherGuideExpertBody}</p>
      </section>
      <p className="teacher-guide-limit">{copy.teacherGuideLimit}</p>
    </article>
  </SiteFrame>;
}

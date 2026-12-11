import { ArrowRight, BookOpen } from "lucide-react";
import { SiteFrame } from "../../components/ui/site-frame";
import { getAppDictionaryMessages, getLocale } from "../../lib/i18n/server";
import { localePath } from "../../lib/i18n/types";
import "./teacher-guide.css";

export async function generateMetadata() {
  const copy = await getAppDictionaryMessages(await getLocale());
  return { title: `${copy.teacherPublicTitle} | SignVoice`, description: copy.teacherPublicIntro };
}

export default async function TeacherIntro() {
  const locale = await getLocale();
  const copy = await getAppDictionaryMessages(locale);
  return <SiteFrame><article className="teacher-guide wrap"><header className="teacher-guide-hero">
    <p className="teacher-guide-eyebrow"><BookOpen size={20} aria-hidden="true" />SignVoice</p>
    <h1>{copy.teacherPublicTitle}</h1><p className="teacher-guide-intro">{copy.teacherPublicIntro}</p>
    <div className="teacher-guide-actions"><a className="teacher-guide-primary" href={localePath("/app/ho-so/giao-vien", locale)}>{copy.teacherApply}<ArrowRight size={20} aria-hidden="true" /></a></div>
  </header></article></SiteFrame>;
}

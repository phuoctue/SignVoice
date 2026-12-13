import { ArrowRight, BookOpen } from "lucide-react";
import { SiteFrame } from "../../components/ui/site-frame";
import { getAppDictionaryMessages, getAppMessages, getLocale } from "../../lib/i18n/server";
import {parseLocale} from '../../lib/i18n/types';
import {authUrl} from '../../lib/auth-rules';
import { localePath } from "../../lib/i18n/types";
import "./teacher-guide.css";

export async function generateMetadata() {
  const copy = await getAppDictionaryMessages(await getLocale());
  return { title: `${copy.teacherPublicTitle} | SignVoice`, description: copy.teacherPublicIntro };
}

export default async function TeacherIntro() {
  const locale = await getLocale();
  const copy = await getAppDictionaryMessages(locale);
  const {teacher} = await getAppMessages(parseLocale(locale));
  return <SiteFrame><article className="teacher-guide wrap"><header className="teacher-guide-hero">
    <p className="teacher-guide-eyebrow"><BookOpen size={20} aria-hidden="true" />SignVoice</p>
    <h1>{copy.teacherPublicTitle}</h1><p className="teacher-guide-intro">{copy.teacherPublicIntro}</p>
    <div className="teacher-guide-actions"><a className="teacher-guide-primary" href={localePath(authUrl('login', localePath('/app/ho-so/giao-vien', locale)), locale)}>{teacher.guideSignin}<ArrowRight size={20} aria-hidden="true" /></a><a href={localePath('/app/ho-so/giao-vien', locale)}>{copy.teacherApply}</a></div>
  </header><ol className="teacher-guide-steps">{[[teacher.whyTitle, teacher.whyText], [teacher.benefitsTitle, teacher.benefitsText], [teacher.reviewTitle, teacher.reviewText]].map(([title, text], index) => <li key={title}><div className="teacher-guide-step-mark"><span>{String(index + 1).padStart(2, '0')}</span></div><div><h2>{title}</h2><p>{text}</p></div></li>)}</ol><p className="teacher-guide-note">{teacher.privacy}</p></article></SiteFrame>;
}

import "server-only";
export { getLocale, getMessages, getTranslations as getT } from "next-intl/server";
import type { Locale } from "./types";

export async function getAppMessages(locale: Locale) {
  const [app, errors, communication, conversation, home, rewards, teacher, classroom] = await Promise.all([
    import(`../../messages/${locale}/app.ts`).then(module => module.default),
    import(`../../messages/${locale}/errors.ts`).then(module => module.default),
    import(`../../messages/${locale}/communication.ts`).then(module => module.default),
    import(`../../messages/${locale}/conversation.ts`).then(module => module.default),
    import(`../../messages/${locale}/home.ts`).then(module => module.default),
    import(`../../messages/${locale}/rewards.ts`).then(module => module.default),
    import(`../../messages/${locale}/teacher.ts`).then(module => module.default),
    import(`../../messages/${locale}/classroom.ts`).then(module => module.default),
  ]);
  return { app, errors, communication, conversation, home, rewards, teacher, classroom };
}

export async function getLearningStudyMessages(locale: Locale) {
  return (await import(`../../messages/${locale}/learningStudy.ts`)).default;
}

export async function getAppDictionaryMessages(locale: Locale) {
  return (await import(`../../messages/${locale}/appDictionary.ts`)).default;
}

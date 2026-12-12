import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { notFound } from "next/navigation";
import { SiteFrame } from "../../../../components/ui/site-frame";
import { PresentationPage } from "../../../../components/presentation-page";
import { collectionSharedHref } from "../../../../lib/app-routes";
import { authUrl } from "../../../../lib/auth-rules";
import { getAppDictionaryMessages, getLocale, getMessages, getT } from "../../../../lib/i18n/server";
import { localePath } from "../../../../lib/i18n/types";
import { isShareCode } from "../../../(app)/app/tu-dien/bo-suu-tap/collection-data";
import { SharedCollection } from "./shared-collection";
import "./shared-collection.css";

// The collection's name stays out of the metadata: people with the link see it, link previews and indexes do not.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const appDictionary = await getAppDictionaryMessages(locale);
  return {
    title: appDictionary.publicSharedMetaTitle,
    description: appDictionary.publicSharedMetaDescription,
    robots: { index: false, follow: false },
  };
}

export default async function SharedCollectionPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ present?: string; follow?: string; sign?: string; mode?: string; session?: string }> }) {
  const { code } = await params;
  if (!isShareCode(code)) notFound();
  const query = await searchParams;
  if (query.present === "1" || query.follow === "1") {
    const backHref = `/bo-suu-tap/chia-se/${code}`;
    return <PresentationPage source={{ kind: "shared", id: code }} backHref={backHref} href={`${backHref}?present=1`} follow={query.follow === "1"} quiz={query.mode === "quiz"} sign={query.sign} liveSession={typeof query.session === 'string' && /^[a-f0-9]{32}$/.test(query.session) ? query.session : undefined} />;
  }
  const [locale, messages, tDict] = await Promise.all([
    getLocale(),
    getMessages(),
    getT("dictionary"),
  ]);
  const appDictionary = await getAppDictionaryMessages(locale);
  const login = authUrl("login", localePath(collectionSharedHref(code), locale));
  const teacher = (await import(`../../../../messages/${locale}/teacher.ts`)).default;
  const dictionaryHref = localePath("/tu-dien", locale);
  return <SiteFrame>
    <div className="wrap shared-public" data-testid="shared-public">
      <nav className="crumb" aria-label={tDict("breadcrumbLabel")}>
        <a href={dictionaryHref}>{tDict("heading")}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{appDictionary.sharedCollectionTitle}</span>
      </nav>
      <NextIntlClientProvider
        locale={locale}
        messages={{ dictionary: messages.dictionary, appDictionary, teacher }}
        timeZone="Asia/Ho_Chi_Minh"
      >
        <SharedCollection code={code} login={login} />
      </NextIntlClientProvider>
      <div className="notice shared-problem shared-no-script">
        <p>{appDictionary.publicSharedNoScript}</p>
        <a href={dictionaryHref}>{appDictionary.openSignDictionary}</a>
      </div>
    </div>
  </SiteFrame>;
}

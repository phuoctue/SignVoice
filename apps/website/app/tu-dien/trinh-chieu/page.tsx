import { notFound } from "next/navigation";
import { PresentationPage } from "../../../components/presentation-page";
import { dictionaryId, type SearchParams } from "../../../lib/dictionary-query";
import { getAppDictionaryMessages, getLocale } from "../../../lib/i18n/server";

export async function generateMetadata() {
  const copy = await getAppDictionaryMessages(await getLocale());
  return { title: copy.presentTitle, robots: { index: false, follow: false }, referrer: "no-referrer" as const };
}
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  const id = dictionaryId(query.categoryId);
  if (!id) notFound();
  return <PresentationPage source={{ kind: "topic", id }} backHref={`/tu-dien?categoryId=${id}`} href={`/tu-dien/trinh-chieu?categoryId=${id}`} follow={query.follow === "1"} quiz={query.mode === "quiz"} sign={typeof query.sign === "string" ? query.sign : undefined} />;
}

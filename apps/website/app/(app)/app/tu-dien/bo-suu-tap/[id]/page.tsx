import { notFound, redirect } from "next/navigation";
import { dictionaryId } from "../../../../../../lib/dictionary-query";
import { CollectionDetail } from "../collection-detail";
import { getLocale } from "../../../../../../lib/i18n/server";
import { localePath } from "../../../../../../lib/i18n/types";

export default async function CollectionDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ present?: string }> }) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();
  if ((await searchParams).present === '1') redirect(localePath(`/app/giao-vien/chuan-bi?collection=${id}`, await getLocale()));
  return <CollectionDetail key={id} id={id} />;
}

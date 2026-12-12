import { notFound, redirect } from "next/navigation";
import { dictionaryId } from "../../../../../../lib/dictionary-query";
import { CollectionDetail } from "../collection-detail";

export default async function CollectionDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ present?: string }> }) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();
  if ((await searchParams).present === '1') redirect(`/app/giao-vien/chuan-bi?collection=${id}`);
  return <CollectionDetail key={id} id={id} />;
}

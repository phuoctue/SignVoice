import { notFound } from "next/navigation";
import { dictionaryId } from "../../../../../../lib/dictionary-query";
import { CollectionDetail } from "../collection-detail";
import { CollectionPresentation } from "../collection-presentation";

export default async function CollectionDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ present?: string }> }) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();
  return (await searchParams).present === "1" ? <CollectionPresentation key={id} id={id} /> : <CollectionDetail key={id} id={id} />;
}

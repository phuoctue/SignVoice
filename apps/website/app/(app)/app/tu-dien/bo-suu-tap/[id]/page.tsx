import { notFound } from "next/navigation";
import { dictionaryId } from "../../../../../../lib/dictionary-query";
import { CollectionDetail } from "../collection-detail";

export default async function CollectionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();
  return <CollectionDetail key={id} id={id} />;
}

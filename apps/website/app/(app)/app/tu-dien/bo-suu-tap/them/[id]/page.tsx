import { notFound } from "next/navigation";
import { dictionaryId } from "../../../../../../../lib/dictionary-query";
import { CollectionList } from "../../collection-list";

export default async function SaveToCollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();
  return <CollectionList entryId={id} />;
}

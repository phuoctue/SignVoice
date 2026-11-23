import { notFound } from "next/navigation";
import { dictionaryId } from "../../../../../../../lib/dictionary-query";
import { CollectionPicker } from "../../collection-picker";

export default async function CollectionPickerPage({ params }: { params: Promise<{ id: string }> }) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();
  return <CollectionPicker key={id} id={id} />;
}

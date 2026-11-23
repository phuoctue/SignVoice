import { notFound } from "next/navigation";
import { dictionaryId } from "../../../../../../../lib/dictionary-query";
import { CollectionPersonalPicker } from "../../collection-personal-picker";

export default async function CollectionPersonalPickerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();
  return <CollectionPersonalPicker key={id} id={id} />;
}

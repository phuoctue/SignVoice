import { notFound } from "next/navigation";
import { isShareCode } from "../../collection-data";
import { SharedCollectionPreview } from "../../collection-shared";

export default async function SharedCollectionPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  if (!isShareCode(code)) notFound();
  return <SharedCollectionPreview key={code} code={code} />;
}

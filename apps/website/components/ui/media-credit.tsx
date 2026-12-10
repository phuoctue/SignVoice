export const mediaSources = [
  {
    prefix: "Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0.",
    name: "KhangCN/Video_VSL",
    sourceUrl: "https://huggingface.co/datasets/KhangCN/Video_VSL",
    license: "Apache 2.0",
    url: "/sign-media/license/apache-2.0",
  },
  {
    prefix: "Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video); giấy phép cc-by-4.0.",
    name: "namwu/ViSignLanguage-Video",
    sourceUrl: "https://huggingface.co/datasets/namwu/ViSignLanguage-Video",
    license: "CC BY 4.0",
    url: "/sign-media/license/cc-by-4.0",
  },
] as const;

export function MediaCredit({
  notes,
  licensePaths,
  labels,
}: {
  notes?: string;
  licensePaths: readonly string[];
  labels?: { sourceDataset: string; licenseLabel: string; licenseTextLabel: string };
}) {
  const source = mediaSources.find(({ prefix }) => notes?.startsWith(prefix));
  if (!source && licensePaths.length === 0) return null;
  const copy = labels ?? {
    sourceDataset: "Bộ dữ liệu gốc:",
    licenseLabel: "Giấy phép",
    licenseTextLabel: "Văn bản giấy phép:",
  };
  return <>
    {source && (
      <p className="source-note">
        {copy.sourceDataset} <a href={source.sourceUrl}>{source.name}</a> · {copy.licenseLabel}{" "}
        <a href={source.url}>{source.license}</a>.
      </p>
    )}
    {!source && licensePaths.map((path) => (
      <p className="source-note" key={path}>
        {copy.licenseTextLabel} <a href={path}>{path}</a>
      </p>
    ))}
  </>;
}

export function SampleMediaCredit({ locale = "vi" }: { locale?: "vi" | "en" } = {}) {
  if (locale === "en") {
    return <p className="sample-credit">
      Reference sign video sources: QIPEDC, {mediaSources.map(({ name, license }) => `${name} (${license})`).join(" and ")}; source and license details are shown on each sign entry.
    </p>;
  }
  return <p className="sample-credit">
    Nguồn video mẫu tham khảo: QIPEDC, {mediaSources.map(({ name, license }) => `${name} (${license})`).join(" và ")}; thông tin nguồn và giấy phép được đặt trong mục thu gọn tại từng ký hiệu.
  </p>;
}

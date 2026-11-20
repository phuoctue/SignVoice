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

export function MediaCredit({ notes, licensePaths }: { notes?: string; licensePaths: readonly string[] }) {
  const source = mediaSources.find(({ prefix }) => notes?.startsWith(prefix));
  if (!source && licensePaths.length === 0) return null;
  return <>
    {source && (
      <p className="source-note">
        Bộ dữ liệu gốc: <a href={source.sourceUrl}>{source.name}</a> · Giấy phép{" "}
        <a href={source.url}>{source.license}</a>.
      </p>
    )}
    {!source && licensePaths.map((path) => (
      <p className="source-note" key={path}>
        Văn bản giấy phép: <a href={path}>{path}</a>
      </p>
    ))}
  </>;
}

export function SampleMediaCredit() {
  return <p className="sample-credit">
    Nguồn video mẫu tham khảo: QIPEDC, {mediaSources.map(({ name, license }) => `${name} (${license})`).join(" và ")}; thông tin nguồn và giấy phép được đặt trong mục thu gọn tại từng ký hiệu.
  </p>;
}

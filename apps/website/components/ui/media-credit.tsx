export const mediaSources = [
  { prefix: "Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0.",
    name: "KhangCN/Video_VSL", sourceUrl: "https://huggingface.co/datasets/KhangCN/Video_VSL",
    license: "Apache 2.0", url: "/sign-media/license/apache-2.0" },
  { prefix: "Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video); giấy phép cc-by-4.0.",
    name: "namwu/ViSignLanguage-Video", sourceUrl: "https://huggingface.co/datasets/namwu/ViSignLanguage-Video",
    license: "CC BY 4.0", url: "/sign-media/license/cc-by-4.0" },
] as const;

export function MediaCredit({ notes }: { notes?: string }) {
  const source = mediaSources.find(({ prefix }) => notes?.startsWith(prefix));
  if (!source) return null;
  return <p className="media-note">Nguồn <a href={source.sourceUrl}>{source.name}</a> ·{" "}
    <a href={source.url}>{source.license}</a>. Video đã bỏ âm thanh và chuyển sang H.264.</p>;
}

export function SampleMediaCredit() {
  return <p className="sample-credit">
    Nguồn video mẫu tham khảo: QIPEDC, {mediaSources.map(({ name, license }) => `${name} (${license})`).join(" và ")}; thông tin nguồn, giấy phép được ghi tại từng mục từ.
  </p>;
}

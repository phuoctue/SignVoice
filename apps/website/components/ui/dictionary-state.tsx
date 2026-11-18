import { SiteFrame } from "./site-frame";

export function DictionaryPending({ detail = false }: { detail?: boolean }) {
  return <div className="dictionary-pending">
    <SiteFrame current={detail ? "detail" : "dictionary"} mainId="noi-dung-dang-tai">
      <section className="wrap band">
        <h1>Từ điển ký hiệu</h1>
        <p role="status">{detail ? "Đang tải ký hiệu…" : "Đang tải mục từ…"}</p>
      </section>
    </SiteFrame>
  </div>;
}

export function DictionaryRetry({ href, title }: { href: string; title: string }) {
  return <div className="notice" role="status">
    <p>{title}</p>
    <a href={href}>Thử lại</a>
  </div>;
}

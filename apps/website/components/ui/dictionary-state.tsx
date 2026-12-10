import { getT } from "../../lib/i18n/server";
import { SiteFrame } from "./site-frame";

export async function DictionaryPending({ detail = false }: { detail?: boolean }) {
  const t = await getT("dictionary");
  return <div className="dictionary-pending">
    <SiteFrame current={detail ? "detail" : "dictionary"} mainId="noi-dung-dang-tai">
      <section className="wrap band">
        <h1>{t("heading")}</h1>
        <p role="status">{detail ? t("loadingDetail") : t("loadingList")}</p>
      </section>
    </SiteFrame>
  </div>;
}

export function DictionaryRetry({ href, title, retryLabel = "Thử lại" }: { href: string; title: string; retryLabel?: string }) {
  return <div className="notice" role="status">
    <p>{title}</p>
    <a href={href}>{retryLabel}</a>
  </div>;
}

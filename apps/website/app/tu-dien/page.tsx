import type { DictionaryPage } from "@signvoice/api-client";
import { redirect } from "next/navigation";
import { ActionLink } from "../../components/ui/action-link";
import { DictionaryRetry } from "../../components/ui/dictionary-state";
import { EntryCards } from "../../components/ui/entry-cards";
import { Arrow } from "../../components/ui/icon";
import { SiteFrame } from "../../components/ui/site-frame";
import {
  type CatalogQuery, dictionaryHref, dictionaryPath, maxPage, pageSize, readDictionaryQuery, readPageCount, type SearchParams,
} from "../../lib/dictionary-query";
import { loadCatalogDefaultPage, pageDictionary } from "../../lib/public-dictionary";
import { pageMetadata, serializeJsonLd, websiteJsonLd } from "../../lib/site-metadata";
import { CatalogPageLink, CatalogToolbar } from "./catalog-toolbar";

export const dynamic = "force-dynamic";
type CatalogProps = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: CatalogProps) {
  const href = dictionaryHref(readDictionaryQuery(await searchParams));
  return pageMetadata(href, "Từ điển ký hiệu | SignVoice",
    "Tìm mục từ, duyệt theo chủ đề, đọc nghĩa và xem video ký hiệu công khai khi có.", href !== dictionaryPath);
}

export default async function Catalog({ searchParams }: CatalogProps) {
  const raw = await searchParams;
  const query = readDictionaryQuery(raw);
  const href = dictionaryHref(query);
  const canonicalParams = new URL(href, "http://localhost").searchParams;
  if (Object.entries(raw).some(([key, value]) => value !== canonicalParams.get(key))) redirect(href);

  const { page, ...filters } = query;
  const clampedPage = Math.min(page, maxPage);
  const client = Promise.resolve().then(() => pageDictionary());
  const useFriendlyDefault = !query.search && !query.sort;

  const [categories, result] = await Promise.all([
    client.then((api) => api.categories()).catch(() => null),
    client.then((api) =>
      useFriendlyDefault
        ? loadCatalogDefaultPage(api, { categoryId: query.categoryId, page: clampedPage, pageSize })
        : api.list({ ...filters, limit: pageSize, skip: (clampedPage - 1) * pageSize }),
    ).catch(() => null),
  ]);

  return <div className="dictionary-loaded">
    {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static schema.org WebSite + SearchAction JSON-LD escaped by serializeJsonLd. */}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd()) }} />
    <SiteFrame current="dictionary">
    <section className="catalog-intro">
      <div className="wrap">
        <div className="split catalog-heading">
          <div><h1>Từ điển ký hiệu</h1>
            <p className="intro">Tra từ trong đời sống, theo chủ đề hoặc bằng tên mục từ.</p></div>
          <ActionLink href="/dang-ky" arrow="out">Đăng ký tài khoản</ActionLink>
        </div>
        <CatalogToolbar query={query} categories={categories} total={result?.pagination.total} />
      </div>
    </section>
    <section className="wrap results" aria-labelledby="results-title">
      <CatalogResults query={query} result={result} />
    </section>
  </SiteFrame></div>;
}

function CatalogResults({ query, result }: { query: CatalogQuery; result: DictionaryPage | null }) {
  const { page } = query;
  const href = dictionaryHref(query);
  const totalPages = result ? readPageCount(result.pagination) : 0;
  const outOfRange = page > Math.max(1, totalPages);
  const filtered = Boolean(query.search || query.categoryId || query.sort);

  return <>
    <div className="section-head result-head">
      <h2 id="results-title">Kết quả tra cứu</h2>
    </div>
    {!result ? <DictionaryRetry href={href} title="Không tải được kết quả" /> :
      outOfRange ? <div className="notice"><p>Trang này không có kết quả.</p>
      <CatalogPageLink href={dictionaryHref(query, 1)}>Về trang 1</CatalogPageLink></div> :
      result.entries.length ? <EntryCards entries={result.entries} prioritizeFirstRow /> :
        <div className="notice">{filtered ? <>
          <p>Không tìm thấy mục từ phù hợp.</p><p>Thử từ khác hoặc xóa bộ lọc.</p>
        </> : <p>Chưa có mục từ công khai.</p>}</div>}
    {!outOfRange && totalPages > 1 && <nav className="pagination" aria-label="Phân trang">
      <p>Trang {page} / {totalPages}</p>
      {page > 1 && <CatalogPageLink className="button secondary" href={dictionaryHref(query, page - 1)}>Trang trước <Arrow name="previous" /></CatalogPageLink>}
      {page < totalPages && <CatalogPageLink className="button secondary" href={dictionaryHref(query, page + 1)}>Trang sau <Arrow name="next" /></CatalogPageLink>}
    </nav>}
  </>;
}

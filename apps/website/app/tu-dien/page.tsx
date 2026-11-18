import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ActionLink } from "../../components/ui/action-link";
import { DictionaryPending, DictionaryRetry } from "../../components/ui/dictionary-state";
import { EntryCards } from "../../components/ui/entry-cards";
import { Icon } from "../../components/ui/icon";
import { SiteFrame } from "../../components/ui/site-frame";
import {
  dictionaryHref, dictionaryPath, maxPage, pageSize, readDictionaryQuery, readPageCount, type SearchParams,
} from "../../lib/dictionary-query";
import { pageDictionary } from "../../lib/public-dictionary";
import { pageMetadata } from "../../lib/site-metadata";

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

  return <Suspense fallback={<DictionaryPending />}>
    <CatalogContent query={query} href={href} />
  </Suspense>;
}

async function CatalogContent({ query, href }: { query: ReturnType<typeof readDictionaryQuery>; href: string }) {
  const { page, ...filters } = query;
  const [result, categories] = await Promise.resolve().then(() => {
    const client = pageDictionary();
    return Promise.all([
      client.list({ ...filters, limit: pageSize, skip: (Math.min(page, maxPage) - 1) * pageSize }).catch(() => null),
      client.categories().catch(() => null),
    ]);
  }).catch(() => [null, null] as const);
  const totalPages = result ? readPageCount(result.pagination) : 0;
  const outOfRange = page > Math.max(1, totalPages);
  const filtered = Boolean(query.search || query.categoryId || query.sort);
  const activeFilters = Number(Boolean(query.categoryId)) + Number(Boolean(query.sort));

  return <div className="dictionary-loaded"><SiteFrame current="dictionary">
    <section className="catalog-intro">
      <div className="wrap">
        <h1>Từ điển ký hiệu</h1>
        <p className="intro">Tìm từ, đọc nghĩa và xem cách ký hiệu trong ngôn ngữ ký hiệu.</p>
        <search aria-label="Tra cứu ký hiệu"><form className="find-form" action={dictionaryPath} method="get">
          <div className="search-field">
            <label htmlFor="search">Từ cần tra</label>
            <div className="search-box">
              <Icon name="search" />
              <input id="search" name="search" type="search" maxLength={200}
                placeholder="Ví dụ: xin chào" defaultValue={query.search} />
            </div>
          </div>
          <details className="filters">
            <summary className="button secondary">
              Bộ lọc{activeFilters > 0 && <span className="filter-count">{activeFilters} đang dùng</span>}
              <span className="filter-caret" aria-hidden="true">⌄</span>
            </summary>
            <div className="filter-fields">
              <div>
                <label htmlFor="category">Chủ đề</label>
                <select id="category" name="categoryId" defaultValue={query.categoryId ?? ""}>
                  <option value="">Tất cả chủ đề</option>
                  {categories?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  {query.categoryId && !categories?.some((category) => category.id === query.categoryId) &&
                    <option value={query.categoryId}>Chủ đề đã chọn</option>}
                </select>
              </div>
              <div>
                <label htmlFor="sort">Sắp xếp</label>
                <select id="sort" name="sort" defaultValue={query.sort ?? ""}>
                  <option value="">Mặc định</option><option value="word_asc">A–Z</option><option value="word_desc">Z–A</option>
                </select>
              </div>
            </div>
          </details>
          <button className="button primary" type="submit">Tìm kiếm</button>
        </form></search>
        {!categories && <p>Chưa tải được danh sách chủ đề. Bạn vẫn có thể tìm theo từ.</p>}
      </div>
    </section>
    <section className="wrap results" aria-labelledby="results-title">
      <div className="section-head result-head">
        <h2 id="results-title">Kết quả tra cứu</h2>{result && <p role="status">{result.pagination.total} mục từ</p>}
      </div>
      {!result ? <DictionaryRetry href={href} title="Không tải được kết quả" /> :
        outOfRange ? <div className="notice"><p>Trang này không có kết quả.</p>
        <a href={dictionaryHref(query, 1)}>Về trang 1</a></div> :
        result.entries.length ? <EntryCards entries={result.entries} /> :
          <div className="notice">{filtered ? <>
            <p>Không tìm thấy mục từ phù hợp.</p><p>Thử từ khác hoặc xóa bộ lọc.</p><a href={dictionaryPath}>Xóa bộ lọc</a>
          </> : <p>Chưa có mục từ công khai.</p>}</div>}
      {!outOfRange && totalPages > 1 && <nav className="pagination" aria-label="Phân trang">
        <p>Trang {page} / {totalPages}</p>
        {page > 1 && <ActionLink href={dictionaryHref(query, page - 1)} arrow="←">Trang trước</ActionLink>}
        {page < totalPages && <ActionLink href={dictionaryHref(query, page + 1)}>Trang sau</ActionLink>}
      </nav>}
    </section>
  </SiteFrame></div>;
}

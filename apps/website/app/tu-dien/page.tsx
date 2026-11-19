import { setTimeout as delay } from "node:timers/promises";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ActionLink } from "../../components/ui/action-link";
import { DictionaryPending, DictionaryRetry } from "../../components/ui/dictionary-state";
import { EntryCards, subjectTheme } from "../../components/ui/entry-cards";
import { Icon } from "../../components/ui/icon";
import { SiteFrame } from "../../components/ui/site-frame";
import {
  dictionaryHref, dictionaryPath, maxPage, pageSize, readDictionaryQuery, readPageCount, type SearchParams,
} from "../../lib/dictionary-query";
import { pageDictionary } from "../../lib/public-dictionary";
import { pageMetadata } from "../../lib/site-metadata";

export const dynamic = "force-dynamic";
type CatalogProps = { searchParams: Promise<SearchParams> };
const bodyFont = new URL("../../public/website-assets/be-vietnam-pro-400.woff2", import.meta.url);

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

  const catalog = CatalogContent({ query, href });
  // Briefly allow a fast response to render once without replacing a loading page.
  const timer = new AbortController();
  const deadline = delay(120, undefined, { signal: timer.signal });
  const ready = await Promise.race([catalog, deadline]).finally(() => timer.abort());
  return <>
    <link rel="preload" href={bodyFont.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />
    {ready ?? <Suspense fallback={<DictionaryPending />}>{catalog}</Suspense>}
  </>;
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
        <p className="intro">Tra từ trong đời sống, theo chủ đề hoặc bằng tên mục từ.</p>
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
    {Boolean(categories?.length) && <nav className="subject-bar" aria-label="Chủ đề ký hiệu">
      <div className="wrap subject-list">
        <a className="subject-chip" href={dictionaryHref({ ...query, categoryId: undefined }, 1)}
          aria-current={query.categoryId ? undefined : "true"}><Icon name="layers" /> Tất cả chủ đề</a>
        {categories?.map((category) => {
          const { tone, icon } = subjectTheme(category.name);
          return <a key={category.id} className={`subject-chip ${tone}`}
            href={dictionaryHref({ ...query, categoryId: category.id }, 1)}
            aria-current={query.categoryId === category.id ? "true" : undefined}>
            <Icon name={icon} /> {category.name}
          </a>;
        })}
      </div>
    </nav>}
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

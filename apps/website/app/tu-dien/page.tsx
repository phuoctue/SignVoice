import type { DictionaryPage } from "@signvoice/api-client";
import { NextIntlClientProvider } from "next-intl";
import { redirect } from "next/navigation";
import { ActionLink } from "../../components/ui/action-link";
import { VslDisclaimer } from "../../components/ui/dictionary-meaning";
import { DictionaryRetry } from "../../components/ui/dictionary-state";
import { EntryCards } from "../../components/ui/entry-cards";
import { Arrow } from "../../components/ui/icon";
import { SiteFrame } from "../../components/ui/site-frame";
import {
  type CatalogQuery, dictionaryHref, dictionaryPath, maxPage, pageSize, readDictionaryQuery, readPageCount, type SearchParams,
} from "../../lib/dictionary-query";
import { getAppDictionaryMessages, getLocale, getMessages, getT } from "../../lib/i18n/server";
import { type Locale, localePath } from "../../lib/i18n/types";
import { loadCatalogDefaultPage, pageDictionary } from "../../lib/public-dictionary";
import { pageMetadata, serializeJsonLd, websiteJsonLd } from "../../lib/site-metadata";
import { CatalogPageLink, CatalogToolbar } from "./catalog-toolbar";

export const dynamic = "force-dynamic";
type CatalogProps = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: CatalogProps) {
  const [locale, t, raw] = await Promise.all([getLocale(), getT("dictionary"), searchParams]);
  const href = dictionaryHref(readDictionaryQuery(raw));
  return pageMetadata(
    localePath(href, locale),
    t("metaTitle"),
    t("metaDescription"),
    href !== dictionaryPath,
  );
}

export default async function Catalog({ searchParams }: CatalogProps) {
  const [locale, t, messages, raw] = await Promise.all([
    getLocale(),
    getT("dictionary"),
    getMessages(),
    searchParams,
  ]);
  const query = readDictionaryQuery(raw);
  const appDictionary = await getAppDictionaryMessages(locale);
  const href = dictionaryHref(query);
  const localizedHref = localePath(href, locale);
  const canonicalParams = new URL(href, "http://localhost").searchParams;
  if (Object.entries(raw).some(([key, value]) => value !== canonicalParams.get(key))) redirect(localizedHref);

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
          <div><h1>{t("heading")}</h1>
            <p className="intro">{t("intro")}</p></div>
          <ActionLink href={localePath("/dang-ky", locale)} arrow="out">{t("registerAccount")}</ActionLink>
        </div>
        <VslDisclaimer locale={locale} />
        <NextIntlClientProvider
          locale={locale}
          messages={{ dictionary: messages.dictionary }}
          timeZone="Asia/Ho_Chi_Minh"
        >
          <CatalogToolbar query={query} categories={categories} total={result?.pagination.total} />
        </NextIntlClientProvider>
        {query.categoryId && Boolean(result?.entries.length) && <a className="button secondary" href={localePath(`/tu-dien/trinh-chieu?categoryId=${query.categoryId}`, locale)}>{appDictionary.presentStart}</a>}
      </div>
    </section>
    <section className="wrap results" aria-labelledby="results-title">
      <CatalogResults query={query} result={result} locale={locale} t={t} />
    </section>
  </SiteFrame></div>;
}

function CatalogResults({ query, result, locale, t }: {
  query: CatalogQuery;
  result: DictionaryPage | null;
  locale: Locale;
  t: Awaited<ReturnType<typeof getT<"dictionary">>>;
}) {
  const { page } = query;
  const href = localePath(dictionaryHref(query), locale);
  const totalPages = result ? readPageCount(result.pagination) : 0;
  const outOfRange = page > Math.max(1, totalPages);
  const filtered = Boolean(query.search || query.categoryId || query.sort);

  return <>
    <div className="section-head result-head">
      <h2 id="results-title">{t("resultsHeading")}</h2>
    </div>
    {!result ? <DictionaryRetry href={href} title={t("loadResultsFailed")} retryLabel={t("retry")} /> :
      outOfRange ? <div className="notice"><p>{t("pageEmpty")}</p>
      <CatalogPageLink href={localePath(dictionaryHref(query, 1), locale)}>{t("backToPageOne")}</CatalogPageLink></div> :
      result.entries.length ? <EntryCards entries={result.entries} prioritizeFirstRow locale={locale} /> :
        <div className="notice">{filtered ? <>
          <p>{t("noMatchesTitle")}</p><p>{t("noMatchesHint")}</p>
        </> : <p>{t("noPublicEntries")}</p>}</div>}
    {!outOfRange && totalPages > 1 && <nav className="pagination" aria-label={t("paginationLabel")}>
      <p>{t("pageOf", { page, totalPages })}</p>
      {page > 1 && <CatalogPageLink className="button secondary" href={localePath(dictionaryHref(query, page - 1), locale)}>{t("previousPage")} <Arrow name="previous" /></CatalogPageLink>}
      {page < totalPages && <CatalogPageLink className="button secondary" href={localePath(dictionaryHref(query, page + 1), locale)}>{t("nextPage")} <Arrow name="next" /></CatalogPageLink>}
    </nav>}
  </>;
}

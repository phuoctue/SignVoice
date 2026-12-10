import { DictionaryApiError, type PublicDictionaryEntry } from "@signvoice/api-client";
import { notFound } from "next/navigation";
import { cache, type ReactNode, Suspense } from "react";
import { ActionLink } from "../../../components/ui/action-link";
import { EnglishMeaningSection, VslDisclaimer } from "../../../components/ui/dictionary-meaning";
import { DictionaryRetry } from "../../../components/ui/dictionary-state";
import { EntryArtwork, EntryCards } from "../../../components/ui/entry-cards";
import { MediaCredit } from "../../../components/ui/media-credit";
import { SignVideo } from "../../../components/ui/sign-video";
import { SiteFrame } from "../../../components/ui/site-frame";
import { dictionaryId, entryDescription, splitEntryNotes } from "../../../lib/dictionary-query";
import { getLocale, getT } from "../../../lib/i18n/server";
import { type Locale, localePath } from "../../../lib/i18n/types";
import { pageDictionary, publicDictionary } from "../../../lib/public-dictionary";
import { definedTermJsonLd, pageMetadata, serializeJsonLd } from "../../../lib/site-metadata";
import MissingSign from "./not-found";

export const dynamic = "force-dynamic";
type DetailProps = { params: Promise<{ id: string }> };

const readEntry = cache(async (id: string) => {
  try {
    return await pageDictionary().detail(id);
  } catch (error) {
    if (error instanceof DictionaryApiError && error.status === 404) return null;
    return undefined;
  }
});

export async function generateMetadata({ params }: DetailProps) {
  const [locale, t, resolvedParams] = await Promise.all([getLocale(), getT("dictionary"), params]);
  const id = dictionaryId(resolvedParams.id);
  const entry = id ? await readEntry(id) : null;
  if (!entry) return {
    title: entry === null ? t("notFoundMetaTitle") : t("metaTitle"),
    description: entry === null ? t("notFoundMetaDescription") : t("detailFallbackDescription"),
    robots: { index: false },
  };
  const preferredText = locale === "en" && entry.meaningEn?.text.trim()
    ? entry.meaningEn.text.trim()
    : entryDescription(entry).trim();
  const normalized = preferredText.replace(/\s+/g, " ");
  const description = normalized.length > 155
    ? `${normalized.slice(0, 154).replace(/\s+\S*$/, "").toWellFormed()}…`
    : normalized || t("detailMetaDescription", { word: entry.word });
  return pageMetadata(
    localePath(`/tu-dien/${entry.id}`, locale),
    t("detailMetaTitle", { word: entry.word }),
    description,
  );
}

async function RelatedSigns({ entry, fallback, locale }: {
  entry: PublicDictionaryEntry; fallback: ReactNode; locale: Locale;
}) {
  try {
    const { entries } = await publicDictionary(undefined, undefined, { timeoutMs: 2_000 })
      .list({ categoryId: entry.category.id, limit: 4 });
    const related = entries.filter(({ id }) => id !== entry.id).slice(0, 3);
    return related.length ? <EntryCards entries={related} locale={locale} /> : fallback;
  } catch {
    return fallback;
  }
}

export default async function Detail({ params }: DetailProps) {
  const [locale, t, resolvedParams] = await Promise.all([getLocale(), getT("dictionary"), params]);
  const id = dictionaryId(resolvedParams.id);
  if (!id) notFound();

  const difficulties = {
    BEGINNER: t("difficultyBeginner"),
    INTERMEDIATE: t("difficultyIntermediate"),
    ADVANCED: t("difficultyAdvanced"),
  };

  // Keep the initial HTML pending while generateMetadata reads the same entry.
  const entry = await readEntry(id);
  if (entry === null) return <div className="dictionary-loaded"><MissingSign /></div>;
  if (!entry) return <div className="dictionary-loaded"><SiteFrame current="detail">
    <section className="wrap band">
      <h1>{t("heading")}</h1>
      <DictionaryRetry href={localePath(`/tu-dien/${id}`, locale)} title={t("loadSignFailed")} retryLabel={t("retry")} />
    </section>
  </SiteFrame></div>;

  const dictionaryRoot = localePath("/tu-dien", locale);
  const subjectHref = localePath(`/tu-dien?categoryId=${entry.category.id}`, locale);
  const relatedFallback = <ActionLink href={subjectHref}>{t("viewAllInTopic")}</ActionLink>;
  const leadImage = entry.videoPath ? undefined : entry.posterPath ?? entry.imagePaths[0];
  const galleryImages = [...new Set(entry.imagePaths)].filter(src => src !== leadImage);
  const gallery = galleryImages.length > 0 && <div className="sign-gallery">
    {galleryImages.map((src, index) =>
      // biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
      <img src={src} alt={t("galleryAlt", { index: index + 1, word: entry.word })} width={320} height={180} loading="lazy" decoding="async" key={src} />)}
  </div>;
  const { guidance, technical, licensePaths } = splitEntryNotes(entry.notes);
  const hasSourceInfo = Boolean(technical || licensePaths.length);
  const entrySummary = entryDescription(entry);
  const videoDescribedBy = guidance ? "entry-definition entry-guidance" : "entry-definition";
  const meaningLabels = {
    label: t("englishMeaningLabel"),
    machineTranslated: t("machineTranslated"),
    unavailable: t("englishMeaningUnavailable"),
  };
  const structuredData = definedTermJsonLd({
    id: entry.id,
    word: entry.word,
    description: entrySummary,
    categoryName: entry.category.name,
    imagePath: entry.posterPath ?? entry.imagePaths[0],
  });

  return <div className="dictionary-loaded">
    {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Schema.org DefinedTerm JSON-LD escaped by serializeJsonLd. */}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }} />
    <SiteFrame current="detail">
    <div className="wrap detail">
      <nav className="crumb" aria-label={t("breadcrumbLabel")}>
        <a href={dictionaryRoot}>{t("heading")}</a>
        <span aria-hidden="true">/</span><a href={subjectHref} lang="vi">{entry.category.name}</a>
        <span aria-hidden="true">/</span><span lang="vi" aria-current="page">{entry.word}</span>
      </nav>
      <div className="detail-title">
        {locale === "en" && <p className="detail-term-eyebrow">{t("vietnameseTermLabel")}</p>}
        <h1 lang="vi">{entry.word}</h1>
        <div className="tags">
          <span className="tag" lang="vi">{entry.category.name}</span>
          {entry.difficulty && <span className="tag tag-positive">{difficulties[entry.difficulty]}</span>}
        </div>
      </div>
      <VslDisclaimer locale={locale} />
      <div className="detail-grid">
        <section className="media-panel" aria-labelledby="video-title">
          <h2 id="video-title">{entry.videoPath ? t("signVideoLabel") : t("signSampleLabel")}</h2>
          {entry.videoPath ? (
            <SignVideo src={entry.videoPath} poster={entry.posterPath} label={t("signVideoAria", { word: entry.word })} describedBy={videoDescribedBy} />
          ) : <>
            <EntryArtwork entry={entry} detail locale={locale} />
            <p className="video-missing">{t("videoMissing")}</p>
          </>}
          {gallery}
        </section>
        <div className="definition">
          {locale === "en" && (
            <EnglishMeaningSection meaning={entry.meaningEn} locale={locale} labels={meaningLabels} />
          )}
          <section>
            <h2>{t("vietnameseDefinitionLabel")}</h2>
            <p id="entry-definition" lang="vi">{entrySummary}</p>
          </section>
          {locale === "vi" && (
            <EnglishMeaningSection meaning={entry.meaningEn} locale={locale} labels={meaningLabels} />
          )}
          {entry.usageExample?.trim() && <section><h2>{t("usageExample")}</h2><blockquote lang="vi">{entry.usageExample}</blockquote></section>}
          {guidance && <section><h2>{t("guidance")}</h2><p id="entry-guidance" className="entry-notes" lang="vi">{guidance}</p></section>}
          {hasSourceInfo && (
            <details className="source-details">
              <summary>
                <span>{t("sourceAndLicense")}</span>
                <svg className="faq-plusminus" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M5 12h14" /><path className="plus-vertical" d="M12 5v14" />
                </svg>
              </summary>
              <div className="source-details-body">
                <MediaCredit
                  notes={entry.notes}
                  licensePaths={licensePaths}
                  labels={{
                    sourceDataset: t("sourceDataset"),
                    licenseLabel: t("licenseLabel"),
                    licenseTextLabel: t("licenseTextLabel"),
                  }}
                />
                {technical && <p className="entry-notes source-technical" lang="vi">{technical}</p>}
              </div>
            </details>
          )}
        </div>
      </div>
      <section className="related" aria-labelledby="related-title">
        <h2 id="related-title">{t("relatedSignsHeading")}</h2>
        <Suspense fallback={relatedFallback}>
          <RelatedSigns entry={entry} fallback={relatedFallback} locale={locale} />
        </Suspense>
      </section>
      <aside className="more" aria-labelledby="more-title">
        <div><h2 id="more-title">{t("moreHeading")}</h2><p>{t("moreBody")}</p></div>
        <ActionLink href={dictionaryRoot}>{t("backToDictionary")}</ActionLink>
      </aside>
    </div>
  </SiteFrame></div>;
}

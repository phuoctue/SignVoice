import { DictionaryApiError, type PublicDictionaryEntry } from "@signvoice/api-client";
import { notFound } from "next/navigation";
import { cache, type ReactNode, Suspense } from "react";
import { ActionLink } from "../../../components/ui/action-link";
import { DictionaryRetry } from "../../../components/ui/dictionary-state";
import { EntryArtwork, EntryCards } from "../../../components/ui/entry-cards";
import { MediaCredit } from "../../../components/ui/media-credit";
import { SignVideo } from "../../../components/ui/sign-video";
import { SiteFrame } from "../../../components/ui/site-frame";
import { dictionaryId, entryDescription, splitEntryNotes } from "../../../lib/dictionary-query";
import { pageDictionary, publicDictionary } from "../../../lib/public-dictionary";
import { definedTermJsonLd, pageMetadata, serializeJsonLd } from "../../../lib/site-metadata";
import MissingSign from "./not-found";

export const dynamic = "force-dynamic";
type DetailProps = { params: Promise<{ id: string }> };
const difficulties = { BEGINNER: "Cơ bản", INTERMEDIATE: "Trung cấp", ADVANCED: "Nâng cao" };

const readEntry = cache(async (id: string) => {
  try {
    return await pageDictionary().detail(id);
  } catch (error) {
    if (error instanceof DictionaryApiError && error.status === 404) return null;
    return undefined;
  }
});

export async function generateMetadata({ params }: DetailProps) {
  const id = dictionaryId((await params).id);
  const entry = id ? await readEntry(id) : null;
  if (!entry) return {
    title: entry === null ? "Không tìm thấy ký hiệu | SignVoice" : "Từ điển ký hiệu | SignVoice",
    description: entry === null
      ? "Ký hiệu này không tồn tại hoặc đã bị gỡ khỏi từ điển công khai SignVoice."
      : "Tra cứu từ vựng và video mẫu ngôn ngữ ký hiệu Việt Nam trên SignVoice.",
    robots: { index: false },
  };
  const definition = entryDescription(entry).trim().replace(/\s+/g, " ");
  const description = definition.length > 155 ? `${definition.slice(0, 154).replace(/\s+\S*$/, "").toWellFormed()}…`
    : definition || `Tra cứu ký hiệu ${entry.word} trong từ điển SignVoice.`;
  return pageMetadata(`/tu-dien/${entry.id}`, `${entry.word} – Ký hiệu | SignVoice`, description);
}

async function RelatedSigns({ entry, fallback }: { entry: PublicDictionaryEntry; fallback: ReactNode }) {
  try {
    const { entries } = await publicDictionary(undefined, undefined, { timeoutMs: 2_000 })
      .list({ categoryId: entry.category.id, limit: 4 });
    const related = entries.filter(({ id }) => id !== entry.id).slice(0, 3);
    return related.length ? <EntryCards entries={related} /> : fallback;
  } catch {
    return fallback;
  }
}

export default async function Detail({ params }: DetailProps) {
  const id = dictionaryId((await params).id);
  if (!id) notFound();

  // Keep the initial HTML pending while generateMetadata reads the same entry.
  const entry = await readEntry(id);
  if (entry === null) return <div className="dictionary-loaded"><MissingSign /></div>;
  if (!entry) return <div className="dictionary-loaded"><SiteFrame current="detail">
    <section className="wrap band">
      <h1>Từ điển ký hiệu</h1>
      <DictionaryRetry href={`/tu-dien/${id}`} title="Không tải được ký hiệu" />
    </section>
  </SiteFrame></div>;
  const subjectHref = `/tu-dien?categoryId=${entry.category.id}`;
  const relatedFallback = <ActionLink href={subjectHref}>Xem tất cả ký hiệu trong chủ đề</ActionLink>;
  const leadImage = entry.videoPath ? undefined : entry.posterPath ?? entry.imagePaths[0];
  const galleryImages = [...new Set(entry.imagePaths)].filter(src => src !== leadImage);
  const gallery = galleryImages.length > 0 && <div className="sign-gallery">
    {galleryImages.map((src, index) =>
      // biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
      <img src={src} alt={`Ảnh minh họa ${index + 1} cho ký hiệu ${entry.word}`} width={320} height={180} loading="lazy" decoding="async" key={src} />)}
  </div>;
  const { guidance, technical, licensePaths } = splitEntryNotes(entry.notes);
  const hasSourceInfo = Boolean(technical || licensePaths.length);
  const entrySummary = entryDescription(entry);
  const videoDescribedBy = guidance ? "entry-definition entry-guidance" : "entry-definition";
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
      <nav className="crumb" aria-label="Đường dẫn trang">
        <a href="/tu-dien">Từ điển ký hiệu</a>
        <span aria-hidden="true">/</span><a href={subjectHref}>{entry.category.name}</a>
        <span aria-hidden="true">/</span><span aria-current="page">{entry.word}</span>
      </nav>
      <div className="detail-title">
        <h1>{entry.word}</h1>
        <div className="tags">
          <span className="tag">{entry.category.name}</span>
          {entry.difficulty && <span className="tag tag-positive">{difficulties[entry.difficulty]}</span>}
        </div>
      </div>
      <div className="detail-grid">
        <section className="media-panel" aria-labelledby="video-title">
          <h2 id="video-title">{entry.videoPath ? "Video ký hiệu" : "Mẫu ký hiệu"}</h2>
          {entry.videoPath ? (
            <SignVideo src={entry.videoPath} poster={entry.posterPath} label={`Video ký hiệu ${entry.word}`} describedBy={videoDescribedBy} />
          ) : <>
            <EntryArtwork entry={entry} detail />
            <p className="video-missing">Mục từ này chưa có video</p>
          </>}
          {gallery}
        </section>
        <div className="definition">
          <section><h2>Nghĩa</h2><p id="entry-definition">{entrySummary}</p></section>
          {entry.usageExample?.trim() && <section><h2>Ví dụ sử dụng</h2><blockquote>{entry.usageExample}</blockquote></section>}
          {guidance && <section><h2>Hướng dẫn</h2><p id="entry-guidance" className="entry-notes">{guidance}</p></section>}
          {hasSourceInfo && (
            <details className="source-details">
              <summary>
                <span>Thông tin nguồn &amp; giấy phép</span>
                <svg className="faq-plusminus" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M5 12h14" /><path className="plus-vertical" d="M12 5v14" />
                </svg>
              </summary>
              <div className="source-details-body">
                <MediaCredit notes={entry.notes} licensePaths={licensePaths} />
                {technical && <p className="entry-notes source-technical">{technical}</p>}
              </div>
            </details>
          )}
        </div>
      </div>
      <section className="related" aria-labelledby="related-title">
        <h2 id="related-title">Ký hiệu cùng chủ đề</h2>
        <Suspense fallback={relatedFallback}>
          <RelatedSigns entry={entry} fallback={relatedFallback} />
        </Suspense>
      </section>
      <aside className="more" aria-labelledby="more-title">
        <div><h2 id="more-title">Tra thêm ký hiệu</h2><p>Tìm từ khác hoặc duyệt theo chủ đề.</p></div>
        <ActionLink href="/tu-dien">Quay lại từ điển</ActionLink>
      </aside>
    </div>
  </SiteFrame></div>;
}

import type { PublicDictionaryEntry } from "@signvoice/api-client";
import { entryDescription } from "../../lib/dictionary-query.ts";
import { localePath, type Locale } from "../../lib/i18n/types.ts";
import enDictionary from "../../messages/en/dictionary.ts";
import viDictionary from "../../messages/vi/dictionary.ts";
import { isMachineTranslatedMeaning } from "./dictionary-meaning.tsx";
import { Arrow, Icon } from "./icon.tsx";

const dictionaryCopy = { vi: viDictionary, en: enDictionary } as const;

export function subjectTheme(name: string) {
  switch (name.toLocaleLowerCase("vi")) {
    case "giao tiếp":
    case "giao tiếp và câu hỏi":
      return { tone: "blue", icon: "chat" } as const;
    case "gia đình":
    case "gia đình và quan hệ":
      return { tone: "teal", icon: "people" } as const;
    case "trường học":
    case "học tập và công việc":
      return { tone: "purple", icon: "book" } as const;
    default:
      return { tone: "blue", icon: "layers" } as const;
  }
}

export function EntryArtwork({ entry, detail = false, priority = false, locale = "vi" }: {
  entry: PublicDictionaryEntry; detail?: boolean; priority?: boolean; locale?: Locale;
}) {
  const preview = entry.posterPath ?? entry.imagePaths[0];
  const { icon } = subjectTheme(entry.category.name);
  const copy = dictionaryCopy[locale];

  if (preview) {
    // biome-ignore lint/performance/noImgElement: Express serves and caches managed dictionary media.
    return <img className="entry-preview" src={preview} alt={detail ? copy.illustrationAlt.replace("{word}", entry.word) : ""}
      width={320} height={180} loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined} decoding={priority ? undefined : "async"} />;
  }

  return <div className="entry-art" aria-hidden="true">
    <div className="art-tile"><Icon name={icon} /></div>
    <span lang={!entry.videoPath && !detail ? "vi" : undefined}>
      {entry.videoPath ? copy.signVideoLabel : detail ? copy.noImageYet : entry.category.name}
    </span>
  </div>;
}

export function EntryCards({ entries, prioritizeFirstRow = false, locale = "vi" }: {
  entries: PublicDictionaryEntry[]; prioritizeFirstRow?: boolean; locale?: Locale;
}) {
  const copy = dictionaryCopy[locale];
  const firstImage = prioritizeFirstRow ? entries.slice(0, 2).findIndex((entry) => entry.posterPath || entry.imagePaths[0]) : -1;
  return <div className="entries">
    {entries.map((entry, index) => {
      const meaning = entry.meaningEn?.text.trim() ? entry.meaningEn : undefined;
      const isDraft = isMachineTranslatedMeaning(meaning);
      return <article className="entry" key={entry.id}>
        <EntryArtwork entry={entry} priority={index === firstImage} locale={locale} />
        <div className="entry-copy">
          <div className="entry-tags">
            <span className="tag" lang="vi">{entry.category.name}</span>
            {entry.videoPath && <span className="tag video-tag"><Icon name="play" /> {copy.hasVideo}</span>}
          </div>
          <h3 lang="vi"><a href={localePath(`/tu-dien/${entry.id}`, locale)}>{entry.word}<span aria-hidden="true"><Arrow name="out" /></span></a></h3>
          {meaning && (
            <div className={`entry-meaning-en${locale === "vi" ? " is-secondary" : ""}`} data-testid="entry-meaning-en">
              <div className="entry-meaning-meta">
                <span className="entry-meaning-label">{copy.englishMeaningLabel}</span>
                {isDraft && <span className="meaning-note" data-testid="meaning-en-draft-note">{copy.machineTranslated}</span>}
              </div>
              <p className="entry-meaning-text" lang="en">{meaning.text}</p>
            </div>
          )}
          <p className="entry-desc" lang="vi">{entryDescription(entry)}</p>
        </div>
      </article>;
    })}
  </div>;
}

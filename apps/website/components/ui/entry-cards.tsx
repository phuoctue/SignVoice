import type { PublicDictionaryEntry } from "@signvoice/api-client";
import { entryDescription } from "../../lib/dictionary-query";
import { Icon } from "./icon";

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

export function EntryArtwork({ entry, detail = false, eager = false, priority = false }: {
  entry: PublicDictionaryEntry; detail?: boolean; eager?: boolean; priority?: boolean;
}) {
  const preview = entry.posterPath ?? entry.imagePaths[0];
  const { icon } = subjectTheme(entry.category.name);

  if (preview) {
    // biome-ignore lint/performance/noImgElement: Express serves and caches managed dictionary media.
    return <img className="entry-preview" src={preview} alt={detail ? `Ảnh minh họa cho ${entry.word}` : ""}
      loading={eager || priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined}
      decoding={eager || priority ? undefined : "async"} />;
  }

  return <div className="entry-art" aria-hidden="true">
    <div className="art-tile"><Icon name={icon} /></div>
    <span>{entry.videoPath ? "Video ký hiệu" : detail ? "Chưa có mẫu hình ảnh" : entry.category.name}</span>
  </div>;
}

export function EntryCards({ entries, prioritizeFirstRow = false }: {
  entries: PublicDictionaryEntry[]; prioritizeFirstRow?: boolean;
}) {
  const firstImage = prioritizeFirstRow ? entries.slice(0, 2).findIndex((entry) => entry.posterPath || entry.imagePaths[0]) : -1;
  return <div className="entries">
    {entries.map((entry, index) => <article className="entry" key={entry.id}>
      <EntryArtwork entry={entry} eager={prioritizeFirstRow && index < 2} priority={index === firstImage} />
      <div className="entry-copy">
        <div className="entry-tags">
          <span className="tag">{entry.category.name}</span>
          {entry.videoPath && <span className="tag video-tag"><Icon name="play" /> Có video</span>}
        </div>
        <h3><a href={`/tu-dien/${entry.id}`}>{entry.word}<span aria-hidden="true">↗</span></a></h3>
        <p>{entryDescription(entry)}</p>
      </div>
    </article>)}
  </div>;
}

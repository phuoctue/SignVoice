import type { PublicDictionaryEntry } from "@signvoice/api-client";

const themes = ["blue", "teal", "purple"];

export function EntryCards({ entries, showThumbnails = true }: {
  entries: PublicDictionaryEntry[];
  showThumbnails?: boolean;
}) {
  return <div className="entries">
    {entries.map((entry, index) => {
      const preview = entry.posterPath ?? entry.imagePaths[0];
      return <article className={`entry ${themes[index % themes.length]}`} key={entry.id}>
        {/* biome-ignore lint/performance/noImgElement: Thumbnails use the managed media cache. */}
        {showThumbnails && preview && <img className="entry-preview" src={preview} alt="" loading="lazy" />}
        <div className="entry-copy">
          <div className="entry-tags">
            <span className="tag">{entry.category.name}</span>
            {entry.videoPath && <span className="tag video-tag">Có video</span>}
          </div>
          <h3><a href={`/tu-dien/${entry.id}`}>{entry.word}<span aria-hidden="true">↗</span></a></h3>
          <p>{entry.definition}</p>
        </div>
      </article>;
    })}
  </div>;
}

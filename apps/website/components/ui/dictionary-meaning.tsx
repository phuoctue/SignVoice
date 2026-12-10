import type { MeaningEn } from "@signvoice/api-client/dictionary-meaning";
import { dictionaryMeaningView, isMachineTranslatedMeaning, vslDisclaimer } from "../../lib/dictionary-meaning";
import type { Locale } from "../../lib/i18n/types";

export { isMachineTranslatedMeaning };

export function VslDisclaimer({
  locale,
  variant = "public",
}: {
  locale: Locale;
  variant?: "public" | "app";
}) {
  return (
    <aside
      className={variant === "app" ? "lib-vsl-disclaimer" : "vsl-disclaimer"}
      role="note"
      data-testid="vsl-disclaimer"
    >
      <svg
        width={18}
        height={18}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </svg>
      <p>{vslDisclaimer[locale]}</p>
    </aside>
  );
}

export type EnglishMeaningLabels = {
  label: string;
  machineTranslated: string;
  unavailable: string;
};

export function EnglishMeaningSection({
  meaning,
  locale,
  labels,
  variant = "public",
}: {
  meaning?: MeaningEn;
  locale: Locale;
  labels: EnglishMeaningLabels;
  variant?: "public" | "app";
}) {
  const view = dictionaryMeaningView(meaning, locale);
  if (!view.visible) return null;

  const sectionClass =
    variant === "app"
      ? `lib-detail-section lib-english-meaning${view.secondary ? " is-secondary" : ""}`
      : `english-meaning-section${view.secondary ? " is-secondary" : ""}`;

  return (
    <section className={sectionClass} data-testid="english-meaning-section">
      <div className="english-meaning-head">
        <h2>{labels.label}</h2>
        {view.text && view.isMachineTranslated && (
          <span
            className={variant === "app" ? "lib-meaning-note" : "meaning-note"}
            data-testid="meaning-en-draft-note"
          >
            {labels.machineTranslated}
          </span>
        )}
      </div>
      {view.text ? (
        <p
          className={variant === "app" ? "lib-english-meaning-text" : "english-meaning-text"}
          lang="en"
          data-testid="english-meaning-text"
        >
          {view.text}
        </p>
      ) : (
        <p
          className={variant === "app" ? "lib-meaning-unavailable" : "meaning-unavailable"}
          data-testid="english-meaning-unavailable"
        >
          {labels.unavailable}
        </p>
      )}
    </section>
  );
}

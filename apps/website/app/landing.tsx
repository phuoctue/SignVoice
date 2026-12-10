import type { PublicDictionaryEntry } from "@signvoice/api-client";
import type { ReactNode } from "react";
import { ActionLink, androidApkUrl } from "../components/ui/action-link";
import { EntryArtwork, EntryCards } from "../components/ui/entry-cards";
import { Arrow, Icon } from "../components/ui/icon";
import { entryDescription } from "../lib/dictionary-query";
import { formatNumber } from "../lib/i18n/format";
import { getLocale, getT } from "../lib/i18n/server";
import { type Locale, localePath } from "../lib/i18n/types";
import { HandDemo, SignSimulationSvg } from "./hand-demo";
import { LandingMotion } from "./landing-motion";
import "./landing.css";

type LandingTranslator = Awaited<ReturnType<typeof getT<"landing">>>;

function DictionaryMockup({ topics, locale, t }: { topics?: number; locale: Locale; t: LandingTranslator }) {
  const chip1 = t("mockupChip1");
  return <div className="feature-art feature-mockup" aria-hidden="true">
    <div className="feature-mockup-inner mockup-dict">
      <div className="mockup-dict-search">
        <Icon name="search" />
        <span>{t("mockupDictSearch")}</span>
        <span className="mockup-dict-kbd">{topics ? t("mockupDictTopicsCount", { count: formatNumber(locale, topics) }) : t("mockupDictTopicsFallback")}</span>
      </div>
      <div className="mockup-dict-chips">
        <span className="mockup-chip is-active">{chip1}</span>
        <span className="mockup-chip">{t("mockupChip2")}</span>
        <span className="mockup-chip">{t("mockupChip3")}</span>
      </div>
      <div className="mockup-dict-cards">
        {["Xin chào", "Cảm ơn", "Tạm biệt"].map((word) => (
          <div className="mockup-dict-card" key={word}>
            <div className="mockup-dict-thumb"><Icon name="play" /></div>
            <div className="mockup-dict-meta">
              <strong lang="vi">{word}</strong>
              <span>{t("mockupCardMeta", { topic: chip1 })}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>;
}

function CameraMockup({ t }: { t: LandingTranslator }) {
  return <div className="feature-art feature-mockup" aria-hidden="true">
    <div className="feature-mockup-inner mockup-camera">
      <div className="mockup-bar">
        <span className="mockup-status"><i /> {t("mockupCameraStatus")}</span>
        <span className="mockup-conf">
          <span lang="vi">Xin chào</span>
          <span className="mockup-demo-tag">{t("demoBadge")}</span>
        </span>
      </div>
      <div className="mockup-viewport">
        <span className="mockup-corner tl" /><span className="mockup-corner tr" />
        <span className="mockup-corner bl" /><span className="mockup-corner br" />
        <div className="mockup-scanline" />
        <SignSimulationSvg className="mockup-hand" viewBox="16 14 328 242" svgTitle={t("handDemoSvgTitle")} />
      </div>
      <div className="mockup-meter"><span /></div>
    </div>
  </div>;
}

function QuizMockup({ t }: { t: LandingTranslator }) {
  return <div className="feature-art feature-mockup" aria-hidden="true">
    <div className="feature-mockup-inner mockup-quiz">
      <div className="mockup-bar">
        <span className="mockup-quiz-title">{t("mockupQuizTitle")}</span>
        <span className="mockup-quiz-pass">{t("demoBadge")}</span>
      </div>
      <div className="mockup-quiz-body">
        <div className="mockup-quiz-preview">
          <div className="mockup-quiz-sim-box">
            <SignSimulationSvg className="mockup-quiz-sim" viewBox="24 16 312 238" svgTitle={t("handDemoSvgTitle")} />
          </div>
        </div>
        <div className="mockup-quiz-options">
          <div className="mockup-option mockup-option-first"><span lang="vi">A. Cảm ơn</span></div>
          <div className="mockup-option mockup-option-answer">
            <span lang="vi">B. Xin chào</span>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m3.5 8.5 3 3 6-6.5" />
            </svg>
          </div>
          <div className="mockup-option"><span lang="vi">C. Tạm biệt</span></div>
        </div>
      </div>
    </div>
  </div>;
}

function LandingActions({ hero = false, locale, t }: { hero?: boolean; locale: Locale; t: LandingTranslator }) {
  return <div className="actions">
    {hero
      ? <ActionLink href={androidApkUrl} primary arrow="down" external label={t("downloadAndroidAria")}>{t("downloadAndroid")}</ActionLink>
      : <ActionLink href={localePath("/dang-ky", locale)} primary arrow="out">{t("createAccount")}</ActionLink>}
    <ActionLink href={localePath("/tu-dien", locale)}>{t("browseDictionary")}</ActionLink>
  </div>;
}

function ProofCount({ value, fallback, locale }: { value?: number; fallback: string; locale: Locale }) {
  if (value === undefined) return <strong>{fallback}</strong>;
  const text = formatNumber(locale, value);
  return <strong><span className="sr-only">{text}</span><span data-count={value} aria-hidden="true">{text}</span></strong>;
}

export async function Landing({ samples, total, topics, greeting, observe }: {
  samples: PublicDictionaryEntry[] | null; total?: number; topics?: number; greeting?: PublicDictionaryEntry; observe?: PublicDictionaryEntry;
}) {
  const [locale, t] = await Promise.all([getLocale(), getT("landing")]);
  const href = (path: string) => localePath(path, locale);

  const strip = [t("strip1"), t("strip2"), t("strip3"), t("strip4"), t("strip5")];
  const useCases = [
    [t("useCaseBeginnerWho"), t("useCaseBeginnerNote")],
    [t("useCaseFamilyWho"), t("useCaseFamilyNote")],
    [t("useCaseTeacherWho"), t("useCaseTeacherNote")],
  ] as const;

  const questions: [string, ReactNode][] = [
    [t("faq1Q"), t("faq1A")],
    [
      t("faq2Q"),
      t.rich("faq2A", {
        registerLink: (chunks) => <a href={href("/dang-ky")}>{chunks}</a>,
      }),
    ],
    [t("faq3Q"), t("faq3A")],
    [t("faq4Q"), t("faq4A")],
    [
      t("faq5Q"),
      t.rich("faq5A", {
        strongPath: (chunks) => <strong>{chunks}</strong>,
        strongGrace: (chunks) => <strong>{chunks}</strong>,
        deletionLink: (chunks) => <a href="/data-deletion">{chunks}</a>,
        privacyLink: (chunks) => <a href="/privacy">{chunks}</a>,
      }),
    ],
    [t("faq6Q"), t("faq6A")],
  ];

  const sample = [observe, ...(samples ?? []).filter(entry => entry.word.toLocaleLowerCase("vi") !== "xin chào"), greeting, ...(samples ?? [])]
    .find(entry => entry?.videoPath && (entry.posterPath || entry.imagePaths[0]));
  const quickEntry = greeting ?? samples?.[0];
  const quickMeaningEn = locale === "en" && quickEntry?.meaningEn?.status === "APPROVED" ? quickEntry.meaningEn.text : undefined;

  return <>
    <section className="hero" id="gioi-thieu" aria-labelledby="hero-title" tabIndex={-1}>
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-grid" aria-hidden="true" />
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <p className="eyebrow"><span aria-hidden="true" /> {t("eyebrow")}</p>
          <h1 id="hero-title"><span className="hero-line"><span>{t("heroLine1")}</span></span>{" "}
            <span className="hero-line hero-accent"><span>{t("heroLine2")}</span></span></h1>
          <p className="intro">{t("heroIntro")}</p>
          <LandingActions hero locale={locale} t={t} />
        </div>

        <div className="hero-stage">
          <div className="stage-chrome" aria-hidden="true">
            <div className="stage-dots"><i /><i /><i /></div>
            <span className="stage-title">{t("stageTitle")}</span>
            <span className="stage-badge">{t("demoBadge")}</span>
          </div>
          <div className="stage-grid">
            <div className="demo-slot">
              <HandDemo caption={t("handDemoCaption")} badge={t("demoBadge")} svgTitle={t("handDemoSvgTitle")} />
            </div>
            <div className="stage-side">
              <div className="stage-card stage-recognition" aria-hidden="true">
                <div className="stage-card-head">
                  <span className="mockup-status"><i /> {t("stagePracticeLabel")}</span>
                  <span className="stage-demo-pill">{t("demoBadge")}</span>
                </div>
                <div className="stage-rec-row">
                  <strong lang="vi">Xin chào</strong>
                  <span className="stage-score-pill">{t("stageScorePill")}</span>
                </div>
                <div className="mockup-meter"><span /></div>
                <p className="stage-note">{t("stagePracticeNote")}</p>
              </div>
              <div className="stage-card stage-quick-dict">
                <div className="stage-card-head">
                  <span className="stage-card-label">{t("quickDictLabel")}</span>
                  <span className="stage-topic-pill" lang={quickEntry ? "vi" : undefined}>{quickEntry?.category.name ?? t("quickDictTopicFallback")}</span>
                </div>
                <div className="stage-dict-entry">
                  <strong lang="vi">{quickEntry?.word ?? "Xin chào"}</strong>
                  <p lang={quickEntry && !quickMeaningEn ? "vi" : undefined}>
                    {quickEntry ? (quickMeaningEn ?? entryDescription(quickEntry)) : t("quickDictFallback")}
                  </p>
                </div>
                <div className="stage-dict-links">
                  <a href={href(quickEntry ? `/tu-dien/${quickEntry.id}` : "/tu-dien")}>
                    {t("viewSign")} <span aria-hidden="true"><Arrow name="out" /></span>
                  </a>
                  <a href={href("/tu-dien?search=c%E1%BA%A3m+%C6%A1n")} lang="vi">Cảm ơn</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <div className="wrap proof-wrap">
      <ul className="proof" aria-label={t("proofAriaLabel")} data-reveal-group>
        <li><Icon name="book" /><div><ProofCount value={total} fallback={t("proofSignsFallback")} locale={locale} /><p>{total === undefined ? t("proofSignsLabelFallback") : t("proofSignsLabel")}</p></div></li>
        <li><Icon name="layers" /><div><ProofCount value={topics} fallback={t("proofTopicsFallback")} locale={locale} /><p>{topics === undefined ? t("proofTopicsLabelFallback") : t("proofTopicsLabel")}</p></div></li>
        <li><Icon name="monitor" /><div><strong>{t("proofPlatforms")}</strong><p>{t("proofPlatformsLabel")}</p></div></li>
      </ul>
    </div>

    <div className="motion-strip">
      <div className="motion-strip-window"><div className="motion-strip-track">
        <div className="motion-strip-group">{strip.map(word => <span key={word}>{word}</span>)}</div>
        <div className="motion-strip-group" aria-hidden="true">{strip.map(word => <span key={word}>{word}</span>)}</div>
      </div></div>
      <label className="motion-strip-pause">
        <input type="checkbox" className="sr-only" aria-label={t("pauseMotionAria")} />
        <span className="strip-pause-icon" aria-hidden="true" />
        <Icon name="play" />
      </label>
    </div>

    <section className="band wrap story" id="cach-bat-dau" aria-labelledby="start-title" tabIndex={-1}>
      <div className="section-head" data-reveal>
        <h2 id="start-title">{t("startTitle")}</h2>
        <p>{t("startSubtitle")}</p>
      </div>
      <div className="steps" data-reveal-group>
        <article className="step step-find">
          <div className="step-rail" aria-hidden="true">
            <span className="step-num">01</span>
            <div className="step-icon"><Icon name="search" /></div>
          </div>
          <div><h3>{t("stepFindTitle")}</h3><p>{t("stepFindBody")}</p>
            <a href={href("/tu-dien")}>{t("stepFindLink")} <span className="step-arrow" aria-hidden="true"><Arrow name="out" /></span></a></div>
        </article>
        <article className="step step-watch">
          <div className="step-watch-copy">
            <div className="step-rail" aria-hidden="true">
              <span className="step-num">02</span>
              <div className="step-icon"><Icon name="play" /></div>
            </div>
            <div><h3>{t("stepWatchTitle")}</h3><p>{t("stepWatchBody")}</p></div>
          </div>
          {sample ? <a className="step-example" href={href(`/tu-dien/${sample.id}`)}>
            <EntryArtwork entry={sample} />
            <span className="step-example-label"><span><small>{t("stepWatchVideoLabel")}</small><strong lang="vi">{sample.word}</strong></span><Icon name="play" /></span>
          </a> : <a className="step-fallback" href="#tu-dien-mau">{t("stepWatchFallbackLink")} <span className="step-arrow" aria-hidden="true"><Arrow name="down" /></span></a>}
        </article>
        <article className="step step-practice">
          <div className="step-rail" aria-hidden="true">
            <span className="step-num">03</span>
            <div className="step-icon"><Icon name="cards" /></div>
          </div>
          <div><h3>{t("stepPracticeTitle")}</h3><p>{t("stepPracticeBody")}</p>
            <a href={href("/dang-ky")}>{t("stepPracticeLink")} <span className="step-arrow" aria-hidden="true"><Arrow name="out" /></span></a></div>
        </article>
      </div>
    </section>

    <section className="feature-band" id="tinh-nang" aria-labelledby="feature-title" tabIndex={-1}>
      <div className="band wrap">
        <div className="section-head" data-reveal>
          <h2 id="feature-title">{t("featuresTitle")}</h2>
          <p>{t("featuresSubtitle")}</p>
          <ul className="use-cases" aria-label={t("useCasesAriaLabel")}>
            {useCases.map(([audience, scenario]) => <li className="use-case" key={audience}>
              <strong className="use-case-who">{audience}</strong><span className="use-case-note">{scenario}</span>
            </li>)}
          </ul>
        </div>
        <div className="feature-grid">
          <article className="feature feature-row feature-row-media-left" data-reveal>
            <DictionaryMockup topics={topics} locale={locale} t={t} />
            <div className="feature-copy">
              <Icon name="book" />
              <h3>{t("featureDictTitle")}</h3>
              <p>{total ? t("featureDictBodyWithCount", { count: formatNumber(locale, total) }) : t("featureDictBodyFallback")}</p>
              <a href={href("/tu-dien")}>{t("featureDictLink")} <span aria-hidden="true"><Arrow name="out" /></span></a>
            </div>
          </article>

          <article className="feature feature-row feature-camera" data-reveal>
            <div className="feature-copy">
              <Icon name="camera" />
              <h3>{t("featureCameraTitle")}</h3>
              <p>{t("featureCameraBody")}</p>
              <a href={href("/dang-ky")}>{t("featureCameraLink")} <span aria-hidden="true"><Arrow name="out" /></span></a>
            </div>
            <CameraMockup t={t} />
          </article>

          <article className="feature feature-row feature-row-media-left feature-quiz" data-reveal>
            <QuizMockup t={t} />
            <div className="feature-copy">
              <Icon name="cards" />
              <h3>{t("featureQuizTitle")}</h3>
              <p>{t("featureQuizBody")}</p>
              <a href={href("/dang-ky")}>{t("featureQuizLink")} <span aria-hidden="true"><Arrow name="out" /></span></a>
            </div>
          </article>

          <article className="feature small-feature" data-reveal>
            <div className="feature-copy"><Icon name="monitor" /><h3>{t("featureSyncTitle")}</h3>
              <p>{t("featureSyncBody")}</p>
            </div>
            <div className="feature-copy"><Icon name="shield" /><h3>{t("featureRewardsTitle")}</h3>
              <p>{t("featureRewardsBody")}</p>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section className="sample-band" id="tu-dien-mau" aria-labelledby="sample-title" tabIndex={-1}>
      <div className="wrap band">
        <div className="section-head split" data-reveal>
          <div><h2 id="sample-title">{t("sampleTitle")}</h2><p>{t("sampleSubtitle")}</p></div>
          <ActionLink href={href("/tu-dien")}>{t("sampleAllLink")}</ActionLink>
        </div>
        <search aria-label={t("sampleSearchAria")} data-reveal><form className="preview-search" action={href("/tu-dien")} method="get">
          <div className="search-field">
            <label htmlFor="preview-search">{t("sampleSearchLabel")}</label>
            <div className="search-box"><Icon name="search" />
              <input id="preview-search" name="search" type="search" maxLength={200} placeholder={t("sampleSearchPlaceholder")} />
            </div>
          </div>
          <button className="button primary" type="submit">{t("sampleSearchSubmit")}</button>
        </form></search>
        {samples?.length ? <div className="sample-entries"><EntryCards entries={samples} /></div> :
          <div className="notice" role="status"><p>{samples ? t("sampleEmpty") : t("sampleLoadError")}</p>
            <ActionLink href={href("/tu-dien")}>{samples ? t("stepFindLink") : t("sampleRetryLink")}</ActionLink>
          </div>}
      </div>
    </section>

    <section className="wrap band faq-band" id="hoi-dap" aria-labelledby="faq-title" tabIndex={-1}>
      <div className="section-head" data-reveal>
        <h2 id="faq-title">{t("faqTitle")}</h2>
        <p>{t("faqSubtitle")}</p>
      </div>
      <div className="faq-grid" data-reveal-group>
        {questions.map(([question, answer]) => <details key={question}>
          <summary>
            <span>{question}</span>
            <svg className="faq-plusminus" width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 12h14" /><path className="plus-vertical" d="M12 5v14" />
            </svg>
          </summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </section>

    <div className="wrap last-wrap">
      <section className="last-cta" aria-labelledby="last-title" data-reveal>
        <div><h2 id="last-title">{t("lastCtaTitle")}</h2><p>{t("lastCtaSubtitle")}</p></div>
        <LandingActions locale={locale} t={t} />
      </section>
    </div>
    <LandingMotion />
  </>;
}

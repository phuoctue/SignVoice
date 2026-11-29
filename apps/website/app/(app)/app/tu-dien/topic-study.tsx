"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  GripVertical,
  Info,
  Lightbulb,
  ListChecks,
  LockKeyhole,
  Maximize2,
  Play,
  Puzzle,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import { ImageLightbox, type LightboxImage, safeLightboxImageSrc } from "../../../../components/ui-app/image-lightbox";
import { answerMaskKindForWord } from "../../../../lib/learning-text";
import { SignVideo } from "../../../../components/ui/sign-video";
import { record } from "../../../../lib/auth-session";
import { AI_DRAFT_TRANSPARENCY_LABEL, isAiDraftContent } from "../../../../lib/content-review-api";
import { splitSource, usableDefinition } from "../../../../lib/learning-text";
import { LearningError, LearningPager } from "./learn-controls";
import {
  clearPracticeDraft,
  decodePracticeSubmitResult,
  decodeTopic,
  hydratePracticeDraft,
  mergeMissedWordIds,
  practiceDraftKey,
  practiceMissedKey,
  type PracticeSubmitResult,
  readMissedWordIds,
  readPracticeDraft,
  readStudyPosition,
  resolveResumeTarget,
  stageLabels,
  type StudyPosition,
  studyPositionKey,
  topicPageUrl,
  writeMissedWordIds,
  writePracticeDraft,
  writeStudyPosition,
} from "./learn-data";
import { LearningPhoto } from "./learn-preview";
import {
  createPracticeId,
  firstUnseenWord,
  generatePracticeQuestions,
  isLessonUnlocked,
  isWordSeen,
  lessonCopy,
  makePracticeSeed,
  nextLessonButtonLabel,
  type PracticeQuestion,
  type PracticeResult,
  type PracticeSummary,
  readSeenIds,
  retryIncorrectQuestions,
  seenStorageKey,
  type StudyWord,
  summarizePracticeResults,
} from "./study-model";
import "./topic-study.css";

type Topic = NonNullable<ReturnType<typeof decodeTopic>>;
type RequestFn = ReturnType<typeof useAppAccount>["request"];
const EMPTY_WORDS: StudyWord[] = [];

const VN_DATE_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function vnTodayDate(): string {
  try {
    return VN_DATE_FORMAT.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function writeSeenIds(storageKey: string, ids: ReadonlySet<string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...ids]));
  } catch {
    // Local seen state is best-effort when storage is restricted.
  }
}

type TopicStudyProps = {
  id: string;
  initialPage?: number;
  initialWordId?: string;
};

export default function TopicStudy(props: TopicStudyProps) {
  const { id: accountId, request } = useAppAccount();
  return <TopicStudySession key={seenStorageKey(accountId, props.id)} {...props} accountId={accountId} request={request} />;
}

function TopicStudySession({ id, initialPage, initialWordId, accountId, request }: TopicStudyProps & {
  accountId: string | null;
  request: RequestFn;
}) {
  const storageKey = seenStorageKey(accountId, id);
  const positionKey = studyPositionKey(accountId, id);
  const missedKey = practiceMissedKey(accountId, id);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => readSeenIds(storageKey));
  const [missedIds, setMissedIds] = useState<string[]>(() => readMissedWordIds(missedKey, accountId));
  const savedPositionPending = useRef<StudyPosition | undefined>(
    !initialPage && !initialWordId ? readStudyPosition(positionKey, accountId) : undefined,
  );
  const [page, setPage] = useState(() => {
    if (initialPage && initialPage >= 1) return initialPage;
    return savedPositionPending.current?.page ?? 1;
  });
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Topic>();
  const cachedPagesRef = useRef<Map<number, StudyWord[]>>(new Map());
  const [previousWords, setPreviousWords] = useState(EMPTY_WORDS);
  const [selected, setSelected] = useState("");
  const [practice, setPractice] = useState(false);
  const [loadingPractice, setLoadingPractice] = useState(false);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeFrame, setActiveFrame] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [focusTick, setFocusTick] = useState(0);

  const resume = useRef(!initialPage);
  const initialWordPending = useRef(initialWordId);
  const previousPage = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const zoomButtonRef = useRef<HTMLButtonElement>(null);
  const practiceLoadAbortRef = useRef<AbortController | null>(null);
  const seenIdsRef = useRef(seenIds);
  seenIdsRef.current = seenIds;

  const collectPreviousWords = useCallback((targetPage: number): StudyWord[] => {
    if (targetPage <= 1) return EMPTY_WORDS;
    const collected: StudyWord[] = [];
    for (let p = 1; p < targetPage; p += 1) {
      const items = cachedPagesRef.current.get(p);
      if (items) collected.push(...items);
    }
    return collected.length > 0 ? collected : EMPTY_WORDS;
  }, []);

  const loadPreviousPagesForPractice = useCallback(
    async (targetPage: number, signal?: AbortSignal): Promise<StudyWord[]> => {
      if (targetPage <= 1) return EMPTY_WORDS;
      const missing: number[] = [];
      const startPage = Math.max(1, targetPage - 20);
      for (let p = startPage; p < targetPage; p += 1) {
        if (!cachedPagesRef.current.has(p)) missing.push(p);
      }
      for (let i = 0; i < missing.length; i += 4) {
        const batch = missing.slice(i, i + 4);
        const fetched = await Promise.all(
          batch.map((p) =>
            request(topicPageUrl(id, p, "ALL"), decodeTopic, { signal })
              .then((res) => ({ p, items: res.items }))
              .catch(() => undefined),
          ),
        );
        if (signal?.aborted) return collectPreviousWords(targetPage);
        for (const entry of fetched) {
          if (entry) cachedPagesRef.current.set(entry.p, entry.items);
        }
      }
      return collectPreviousWords(targetPage);
    },
    [collectPreviousWords, id, request],
  );

  useEffect(() => () => practiceLoadAbortRef.current?.abort(), []);

  useEffect(() => {
    function mergeSeen(event: StorageEvent) {
      if (event.key !== storageKey || event.storageArea !== window.localStorage) return;
      const stored = readSeenIds(storageKey);
      const combined = new Set([...stored, ...seenIdsRef.current]);
      if (combined.size !== stored.size) writeSeenIds(storageKey, combined);
      seenIdsRef.current = combined;
      setSeenIds(combined);
    }
    window.addEventListener("storage", mergeSeen);
    return () => window.removeEventListener("storage", mergeSeen);
  }, [storageKey]);

  const markWordSeen = useCallback(
    (word: StudyWord) => {
      if (word.stage !== "LEARNING") return seenIdsRef.current;
      if (seenIdsRef.current.has(word.id)) return seenIdsRef.current;
      const next = new Set([...readSeenIds(storageKey), ...seenIdsRef.current]);
      next.add(word.id);
      seenIdsRef.current = next;
      setSeenIds(next);
      writeSeenIds(storageKey, next);
      return next;
    },
    [storageKey],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly retries the same API read after a failure.
  useEffect(() => {
    practiceLoadAbortRef.current?.abort();
    practiceLoadAbortRef.current = null;
    setLoadingPractice(false);
    const controller = new AbortController();
    setBusy(true);
    setError("");
    void (async () => {
      let topic = await request(topicPageUrl(id, page, "ALL"), decodeTopic, { signal: controller.signal });
      if (!topic.enrolled && topic.total > 0) {
        await request(`/api/v1/learning/topics/${id}/start`, record, { method: "POST", signal: controller.signal });
        topic = { ...topic, enrolled: true };
      }
      if (controller.signal.aborted) return;

      cachedPagesRef.current.set(page, topic.items);

      if (page > topic.pages) {
        resume.current = false;
        savedPositionPending.current = undefined;
        const fallback =
          typeof topic.resumePage === "number" && topic.resumePage >= 1 && topic.resumePage <= topic.pages
            ? topic.resumePage
            : topic.pages;
        setPage(fallback);
        return;
      }

      const currentSeen = seenIdsRef.current;
      let resolvedSelected: string | undefined;

      if (resume.current) {
        resume.current = false;
        const savedPos = savedPositionPending.current;
        savedPositionPending.current = undefined;
        const decision = resolveResumeTarget({
          items: topic.items,
          page,
          pages: topic.pages,
          resumePage: topic.resumePage,
          savedPosition: savedPos,
          seenIds: currentSeen,
        });
        if (decision.action === "redirect") {
          setPage(decision.page);
          return;
        }
        resolvedSelected = decision.wordId;
      }

      const requestedWord = initialWordPending.current;
      initialWordPending.current = undefined;
      const pageAllSeen = topic.items.length > 0 && topic.items.every((item) => isWordSeen(item, currentSeen));
      const hasActiveDraft =
        pageAllSeen &&
        !requestedWord &&
        !previousPage.current &&
        Boolean(readPracticeDraft(practiceDraftKey(accountId, id, page), { accountId, topicId: id, page }));

      if (page > 1) {
        if (hasActiveDraft) {
          await loadPreviousPagesForPractice(page, controller.signal);
          if (controller.signal.aborted) return;
        } else if (
          !cachedPagesRef.current.has(1) &&
          topic.items.filter((item) => item.videoPath).length < 4
        ) {
          const first = await request(topicPageUrl(id, 1, "ALL"), decodeTopic, { signal: controller.signal }).catch(
            () => undefined,
          );
          if (controller.signal.aborted) return;
          if (first) cachedPagesRef.current.set(1, first.items);
        }
      }

      setPreviousWords(collectPreviousWords(page));
      setData(topic);
      if (previousPage.current && isLessonUnlocked(topic.items, topic.items.length - 1, currentSeen)) {
        setSelected(topic.items.at(-1)?.id ?? "");
      } else if (requestedWord && topic.items.some((item) => item.id === requestedWord)) {
        const requestedIdx = topic.items.findIndex((item) => item.id === requestedWord);
        setSelected(
          isLessonUnlocked(topic.items, requestedIdx, currentSeen)
            ? requestedWord
            : firstUnseenWord(topic.items, currentSeen),
        );
      } else if (resolvedSelected !== undefined) {
        setSelected(resolvedSelected);
      } else {
        setSelected(firstUnseenWord(topic.items, currentSeen));
      }
      previousPage.current = false;
      setPractice(hasActiveDraft);
      setFinished(false);
      setActiveFrame(0);
      setLightboxOpen(false);
    })()
      .catch(() => {
        if (!controller.signal.aborted) {
          setData(undefined);
          setError("Chưa tải được bài học. Hãy kiểm tra mạng và thử lại.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [accountId, collectPreviousWords, id, loadPreviousPagesForPractice, page, revision, request]);

  useEffect(() => {
    if (busy || !data || !selected || finished) return;
    if (!data.items.some((item) => item.id === selected)) return;
    writeStudyPosition(positionKey, {
      accountId: accountId || "anon",
      page,
      wordId: selected,
    });
  }, [accountId, busy, data, finished, page, positionKey, selected]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: focusTick intentionally moves focus after DOM transitions commit.
  useEffect(() => {
    if (focusTick === 0) return;
    headingRef.current?.focus();
  }, [focusTick, selected, finished]);

  const words = data?.items ?? EMPTY_WORDS;
  const index = Math.max(0, words.findIndex((item) => item.id === selected));
  const word = words[index];
  const copy = word ? lessonCopy(word) : undefined;
  const guidance = word ? splitSource(word.notes).note : "";

  const hasPractice = useMemo(() => {
    return (
      generatePracticeQuestions(
        words,
        makePracticeSeed({ accountId, date: vnTodayDate(), topicId: id, page }),
        previousWords,
        missedIds,
      ).length > 0
    );
  }, [accountId, id, missedIds, page, previousWords, words]);

  const pageSeenComplete = words.length > 0 && words.every((item) => isWordSeen(item, seenIds));
  const complete = data?.summary.remembered ?? 0;
  const total = data?.summary.total ?? 0;
  const percent = total ? Math.round((complete / total) * 100) : 0;
  const offset = (page - 1) * 10;

  const lightboxImages = useMemo<LightboxImage[]>(() => {
    if (!word || !copy) return [];
    return copy.frames.flatMap((src, idx) => {
      const safe = safeLightboxImageSrc(src);
      if (!safe) return [];
      return [
        {
          src: safe,
          alt: `Ký hiệu ${word.word} – Bước ${idx + 1}/${copy.frames.length}`,
          caption: `Bước ${idx + 1}/${copy.frames.length}`,
        },
      ];
    });
  }, [copy, word]);

  async function openPractice() {
    if (loadingPractice) return;
    const startPage = Math.max(1, page - 20);
    let hasMissing = false;
    for (let p = startPage; p < page; p += 1) {
      if (!cachedPagesRef.current.has(p)) {
        hasMissing = true;
        break;
      }
    }
    if (!hasMissing) {
      setPreviousWords(collectPreviousWords(page));
      setPractice(true);
      setFinished(false);
      setMobileMenuOpen(false);
      return;
    }
    practiceLoadAbortRef.current?.abort();
    const controller = new AbortController();
    practiceLoadAbortRef.current = controller;
    setLoadingPractice(true);
    try {
      const loaded = await loadPreviousPagesForPractice(page, controller.signal);
      if (controller.signal.aborted) return;
      setPreviousWords(loaded);
      setPractice(true);
      setFinished(false);
      setMobileMenuOpen(false);
    } finally {
      if (!controller.signal.aborted) {
        practiceLoadAbortRef.current = null;
        setLoadingPractice(false);
      }
    }
  }

  function choose(wordId: string) {
    const targetIndex = words.findIndex((item) => item.id === wordId);
    if (!isLessonUnlocked(words, targetIndex, seenIds)) return;
    clearPracticeDraft(practiceDraftKey(accountId, id, page));
    setSelected(wordId);
    setPractice(false);
    setFinished(false);
    setError("");
    setActiveFrame(0);
    setLightboxOpen(false);
    setMobileMenuOpen(false);
    setFocusTick((tick) => tick + 1);
  }

  function advanceAfterPractice() {
    clearPracticeDraft(practiceDraftKey(accountId, id, page));
    if (data && page < data.pages) {
      setData(undefined);
      setPractice(false);
      setPage(page + 1);
    } else {
      setPractice(false);
      setFinished(true);
      setFocusTick((tick) => tick + 1);
    }
  }

  function handleNextLesson() {
    if (!word || !isLessonUnlocked(words, index, seenIds)) return;
    const nextSeen = markWordSeen(word);
    setError("");
    setActiveFrame(0);
    setLightboxOpen(false);

    if (index + 1 < words.length) {
      const nextWord = words[index + 1];
      setSelected(isLessonUnlocked(words, index + 1, nextSeen) ? nextWord.id : firstUnseenWord(words, nextSeen));
      setPractice(false);
      setFinished(false);
      setFocusTick((tick) => tick + 1);
      return;
    }

    const remainingUnseen = words.find((item) => !isWordSeen(item, nextSeen));
    if (remainingUnseen) {
      setSelected(remainingUnseen.id);
      setPractice(false);
      setFocusTick((tick) => tick + 1);
      return;
    }

    if (hasPractice) {
      void openPractice();
      return;
    }

    if (data && page < data.pages) {
      setData(undefined);
      setPage(page + 1);
      return;
    }

    setFinished(true);
    setFocusTick((tick) => tick + 1);
  }

  const handleRecordMissed = useCallback(
    (practiceSummary: PracticeSummary) => {
      setMissedIds((prev) => {
        const next = mergeMissedWordIds(prev, practiceSummary.words);
        writeMissedWordIds(missedKey, accountId, next);
        return next;
      });
    },
    [accountId, missedKey],
  );

  const handlePracticeSaved = useCallback(
    (result: PracticeSubmitResult) => {
      const updatedById = new Map(result.updated.map((row) => [row.entryId, row]));

      for (const [cachedPage, items] of cachedPagesRef.current.entries()) {
        cachedPagesRef.current.set(
          cachedPage,
          items.map((item) => {
            const row = updatedById.get(item.id);
            return row ? { ...item, stage: row.stage } : item;
          }),
        );
      }
      setPreviousWords(collectPreviousWords(page));

      setData((current) => {
        if (!current) return current;
        const summary = { ...current.summary };
        const onPageIds = new Set<string>();
        const items = current.items.map((item) => {
          onPageIds.add(item.id);
          const row = updatedById.get(item.id);
          if (!row) return item;
          if (item.stage !== row.stage) {
            const before = item.stage === "LEARNING" ? "learning" : item.stage === "REVIEW" ? "review" : "remembered";
            const after = row.stage === "LEARNING" ? "learning" : row.stage === "REVIEW" ? "review" : "remembered";
            summary[before] -= 1;
            summary[after] += 1;
          }
          return { ...item, stage: row.stage };
        });
        const offPagePromoted = result.replayed
          ? 0
          : result.updated.filter((row) => row.promoted && !onPageIds.has(row.entryId)).length;
        summary.learning -= offPagePromoted;
        summary.remembered += offPagePromoted;
        return {
          ...current,
          items,
          summary: {
            ...summary,
            learning: Math.max(0, summary.learning),
            review: Math.max(0, summary.review),
            remembered: Math.min(summary.total, Math.max(0, summary.remembered)),
          },
        };
      });
    },
    [collectPreviousWords, page],
  );

  const primaryButtonText = nextLessonButtonLabel({
    isLastOnPage: index === words.length - 1,
    hasPractice,
    hasNextPage: page < (data?.pages ?? 1),
  });

  const currentStageBadge = word
    ? word.stage === "REMEMBERED"
      ? { label: stageLabels.REMEMBERED, tone: "remembered" }
      : word.stage === "REVIEW"
        ? { label: stageLabels.REVIEW, tone: "review" }
        : seenIds.has(word.id)
          ? { label: "Đã xem", tone: "seen" }
          : { label: stageLabels.LEARNING, tone: "learning" }
    : undefined;

  return (
    <div className="topic-study" data-testid="topic-study">
      <AppHeaderContent title="Đang học" />
      <header className="study-header">
        <AppLink href={`/app/tu-dien/chu-de/${id}`} className="study-back">
          <ArrowLeft size={20} aria-hidden="true" />
          {data?.name ?? "Bài học chủ đề"}
        </AppLink>
        <div>
          <span className="study-pill">
            {practice ? "Luyện tập" : `Bài ${String(offset + index + 1).padStart(2, "0")} / ${total}`}
          </span>
          <span>
            Đã nhớ <strong>{percent}%</strong>
          </span>
        </div>
      </header>
      <progress className="study-top-track" value={complete} max={total || 1} aria-label="Tiến độ ghi nhớ chủ đề" />
      {busy && (
        <p role="status" className="study-panel">
          Đang tải bài học…
        </p>
      )}
      {error && <LearningError message={error} retry={() => setRevision((value) => value + 1)} />}
      {!busy && data && !words.length && (
        <section className="study-panel">
          <h1>Chủ đề chưa có ký hiệu</h1>
          <AppLink href="/app/tu-dien">Khám phá chủ đề khác</AppLink>
        </section>
      )}
      {!busy && data && !!words.length && (
        <div className="study-layout">
          <div className="study-content">
            {finished ? (
              <section className="study-panel study-finish" role="status">
                <CheckCircle2 size={48} aria-hidden="true" />
                <h1 ref={headingRef} tabIndex={-1}>
                  Bạn đã xem hết chủ đề
                </h1>
                <p>
                  Đã ghi nhớ {complete}/{total} ký hiệu. Bạn luôn có thể mở lại từng bài hoặc làm lại luyện tập để củng cố.
                </p>
                <div className="study-footer study-finish-actions">
                  <AppLink href={`/app/tu-dien/chu-de/${id}`} className="study-button">
                    Danh sách từ chủ đề
                  </AppLink>
                  <AppLink href="/app/tu-dien" className="study-button primary">
                    Khám phá chủ đề khác
                    <ArrowRight size={18} aria-hidden="true" />
                  </AppLink>
                </div>
              </section>
            ) : practice ? (
              <VideoPractice
                key={`${id}-${page}`}
                topicId={id}
                accountId={accountId}
                page={page}
                pages={data.pages}
                words={words}
                previousWords={previousWords}
                priorIncorrectIds={missedIds}
                request={request}
                back={() => {
                  clearPracticeDraft(practiceDraftKey(accountId, id, page));
                  setPractice(false);
                  setSelected(words[words.length - 1].id);
                  setFocusTick((tick) => tick + 1);
                }}
                skip={advanceAfterPractice}
                done={advanceAfterPractice}
                onRecordMissed={handleRecordMissed}
                onSaved={handlePracticeSaved}
              />
            ) : (
              word && (
                <>
                  <section className="study-panel study-overview">
                    <header className="study-lesson-title">
                      <div className="study-lesson-badges">
                        <span className="study-pill">{data.name}</span>
                        {currentStageBadge && (
                          <span className={`study-stage-badge tone-${currentStageBadge.tone}`}>
                            {currentStageBadge.label}
                          </span>
                        )}
                      </div>
                      <h1 ref={headingRef} tabIndex={-1}>
                        Bài {String(offset + index + 1).padStart(2, "0")} – {word.word}
                      </h1>
                    </header>
                  </section>

                  <section className="study-media" aria-label={`Ký hiệu mẫu: ${word.word}`}>
                    <span className="study-media-tag">Ký hiệu mẫu</span>
                    {word.videoPath ? (
                      <SignVideo
                        key={word.id}
                        src={word.videoPath}
                        poster={word.posterPath}
                        label={`Video mẫu ${word.word}`}
                      />
                    ) : (
                      <>
                        <LearningPhoto src={word.posterPath ?? word.imagePaths[0]} word={word.word} cover />
                        <p className="study-media-missing">
                          Ký hiệu này chưa có video. Bạn có thể xem ảnh và nội dung bên dưới.
                        </p>
                      </>
                    )}
                  </section>

                  <article className="study-panel study-details">
                    {copy?.meaning && (
                      <section className="study-section">
                        <h2>
                          <BookOpen size={18} aria-hidden="true" />
                          Nghĩa
                        </h2>
                        <p className="study-text">{copy.meaning}</p>
                        {!copy.example && isAiDraftContent(word.contentSource) && (
                          <p
                            className="study-note flex items-center gap-1.5"
                            role="note"
                            data-testid="study-ai-draft-notice"
                          >
                            <Info size={14} className="shrink-0" aria-hidden="true" />
                            <span>{AI_DRAFT_TRANSPARENCY_LABEL}</span>
                          </p>
                        )}
                      </section>
                    )}

                    {copy?.example && (
                      <section className="study-section">
                        <h2>Ví dụ</h2>
                        <blockquote className="study-example">{copy.example}</blockquote>
                        {isAiDraftContent(word.contentSource) && (
                          <p
                            className="study-note flex items-center gap-1.5"
                            role="note"
                            data-testid="study-ai-draft-notice"
                          >
                            <Info size={14} className="shrink-0" aria-hidden="true" />
                            <span>{AI_DRAFT_TRANSPARENCY_LABEL}</span>
                          </p>
                        )}
                      </section>
                    )}

                    {guidance && (
                      <section className="study-section">
                        <h2>Hướng dẫn</h2>
                        <p className="study-text">{guidance}</p>
                      </section>
                    )}

                    {copy && copy.frames.length > 0 && (
                      <section className="study-section">
                        <div className="study-frames-header">
                          <h2>Khung hình theo thứ tự</h2>
                          {lightboxImages.length > 0 && (
                            <button
                              ref={zoomButtonRef}
                              type="button"
                              className="study-zoom-btn"
                              onClick={() => setLightboxOpen(true)}
                            >
                              <Maximize2 size={15} aria-hidden="true" />
                              Phóng to (Bước {Math.min(activeFrame, copy.frames.length - 1) + 1}/{copy.frames.length})
                            </button>
                          )}
                        </div>
                        <div className="study-images">
                          {copy.frames.map((src, frameIndex) => {
                            const selectedFrame = activeFrame === frameIndex;
                            const stepLabel = `Bước ${frameIndex + 1}/${copy.frames.length}`;
                            return (
                              <button
                                key={src}
                                type="button"
                                className={`study-frame-btn${selectedFrame ? " active" : ""}`}
                                aria-pressed={selectedFrame}
                                onClick={() => {
                                  if (selectedFrame && lightboxImages.length > 0) {
                                    setLightboxOpen(true);
                                  } else {
                                    setActiveFrame(frameIndex);
                                  }
                                }}
                                onDoubleClick={() => {
                                  setActiveFrame(frameIndex);
                                  if (lightboxImages.length > 0) setLightboxOpen(true);
                                }}
                              >
                                <LearningPhoto src={src} word={`${word.word} ${stepLabel}`} />
                                <span className="study-frame-label">{stepLabel}</span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    <aside className="study-tip">
                      <Lightbulb size={20} aria-hidden="true" />
                      <div>
                        <h2>Mẹo học</h2>
                        <p>
                          Chỉnh tốc độ chậm hơn trong trình phát video để quan sát hướng tay, rồi lặp lại theo từng khung hình.
                        </p>
                      </div>
                    </aside>

                    {copy?.source && <p className="study-source">{copy.source}</p>}

                    {word.stage === "REVIEW" && (
                      <p className="study-note">
                        Ký hiệu này đang ở trạng thái Cần ôn. Xem lại bài học không thay đổi lịch ôn tập đã lưu.
                      </p>
                    )}

                    <footer className="study-footer">
                      <button
                        className="study-button"
                        type="button"
                        disabled={
                          (index === 0 && page === 1) ||
                          (index > 0 && !isLessonUnlocked(words, index - 1, seenIds))
                        }
                        onClick={() => {
                          if (index > 0) choose(words[index - 1].id);
                          else {
                            previousPage.current = true;
                            setData(undefined);
                            setPage(page - 1);
                          }
                        }}
                      >
                        <ArrowLeft size={18} aria-hidden="true" />
                        Bài trước
                      </button>
                      <button
                        className="study-button primary"
                        type="button"
                        disabled={loadingPractice}
                        onClick={handleNextLesson}
                      >
                        {loadingPractice ? "Đang chuẩn bị luyện tập…" : primaryButtonText}
                        <ArrowRight size={18} aria-hidden="true" />
                      </button>
                    </footer>
                    <p className="study-note">
                      {word.stage === "LEARNING"
                        ? hasPractice
                          ? "Chuyển bài sẽ đánh dấu đã xem. Hoàn thành luyện tập cuối trang để xác nhận đã nhớ."
                          : "Chuyển bài sẽ đánh dấu đã xem. Trang này chưa đủ mẫu khác nhau để luyện tập với 4 lựa chọn."
                        : "Bạn đang xem lại ký hiệu đã học; xem lại không thay đổi tiến độ."}
                    </p>
                  </article>

                  {lightboxImages.length > 0 && (
                    <ImageLightbox
                      open={lightboxOpen}
                      images={lightboxImages}
                      initialIndex={Math.min(activeFrame, lightboxImages.length - 1)}
                      title={word.word}
                      onIndexChange={setActiveFrame}
                      onClose={() => setLightboxOpen(false)}
                      returnFocusRef={zoomButtonRef}
                    />
                  )}
                </>
              )
            )}
          </div>

          <aside className={`study-panel study-sidebar${mobileMenuOpen ? " is-open" : ""}`} aria-label="Danh sách bài học">
            <button
              type="button"
              className="study-mobile-toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls="study-sidebar-body"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <span className="study-mobile-toggle-title">
                <ListChecks size={18} aria-hidden="true" />
                <span>
                  Danh sách bài · Trang {page}/{data.pages} ({complete}/{total} đã nhớ)
                </span>
              </span>
              <ChevronDown
                size={18}
                aria-hidden="true"
                className={`study-mobile-chevron${mobileMenuOpen ? " rotated" : ""}`}
              />
            </button>

            <div id="study-sidebar-body" className="study-sidebar-body">
              <h2>{data.name}</h2>
              <div className="study-progress-label">
                <span>
                  {complete} / {total} ký hiệu đã nhớ
                </span>
                <strong>{percent}%</strong>
              </div>
              <progress value={complete} max={total || 1} aria-label="Ký hiệu đã ghi nhớ" />
              <nav aria-label="Các bài trong chủ đề">
                {words.map((item, position) => {
                  const unlocked = isLessonUnlocked(words, position, seenIds);
                  const seen = item.stage === "LEARNING" && seenIds.has(item.id);
                  const isActive = !practice && !finished && word?.id === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      disabled={!unlocked}
                      title={!unlocked ? "Xem các bài trước để mở bài này" : undefined}
                      className={`study-lesson ${isActive ? "active" : ""}`}
                      aria-current={isActive ? "step" : undefined}
                      onClick={() => choose(item.id)}
                    >
                      {!unlocked ? (
                        <LockKeyhole size={17} aria-hidden="true" />
                      ) : item.stage === "REMEMBERED" ? (
                        <CheckCircle2 className="study-learned" size={18} aria-hidden="true" />
                      ) : item.stage === "REVIEW" ? (
                        <RotateCcw className="study-review-icon" size={17} aria-hidden="true" />
                      ) : seen ? (
                        <Eye className="study-seen" size={17} aria-hidden="true" />
                      ) : (
                        <Play size={17} aria-hidden="true" />
                      )}
                      <span className="study-ordinal">{String(offset + position + 1).padStart(2, "0")}</span>
                      <span className="study-lesson-word">{item.word}</span>
                      {item.stage === "REVIEW" && <span className="study-lesson-tag review">Cần ôn</span>}
                    </button>
                  );
                })}
                {hasPractice && (
                  <button
                    type="button"
                    disabled={!pageSeenComplete || loadingPractice}
                    title={!pageSeenComplete ? "Xem hết các bài trên trang để mở luyện tập" : undefined}
                    className={`study-lesson study-practice-link ${practice ? "active" : ""}`}
                    aria-current={practice ? "step" : undefined}
                    onClick={() => {
                      if (pageSeenComplete) {
                        void openPractice();
                      }
                    }}
                  >
                    <Puzzle size={19} aria-hidden="true" />
                    <span>Luyện tập</span>
                  </button>
                )}
              </nav>
              <LearningPager
                page={page}
                pages={data.pages}
                nextDisabled={!pageSeenComplete}
                change={(next) => {
                  if (next > page && !pageSeenComplete) return;
                  clearPracticeDraft(practiceDraftKey(accountId, id, page));
                  setData(undefined);
                  setPage(next);
                  setMobileMenuOpen(false);
                }}
              />
              <p className="study-note">
                Trang {page}/{data.pages} · {total} ký hiệu
                <br />
                Xem bài trước để mở bài kế. Hoàn thành luyện tập để ghi nhớ ký hiệu.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

type SubmitState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved"; response: PracticeSubmitResult }
  | { status: "error"; message: string };

type PendingPractice = { practiceId: string; results: PracticeResult[] };
const practiceSaveError = "Chưa lưu được kết quả luyện tập. Kết quả lượt này vẫn được giữ nguyên; hãy thử lưu lại.";

function readPendingPractice(key: string): PendingPractice | undefined {
  try {
    const pending = record(JSON.parse(window.sessionStorage.getItem(key) ?? "null"));
    if (!pending || typeof pending.practiceId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(pending.practiceId)
      || !Array.isArray(pending.results) || pending.results.length < 1 || pending.results.length > 20) return;
    const results: PracticeResult[] = [];
    for (const raw of pending.results) {
      const row = record(raw);
      if (!row || typeof row.entryId !== "string" || !/^[a-f0-9]{24}$/i.test(row.entryId)
        || (row.direction !== "WORD_TO_VIDEO" && row.direction !== "VIDEO_TO_MEANING") || typeof row.correct !== "boolean"
        || typeof row.attempts !== "number" || !Number.isInteger(row.attempts) || row.attempts < 1 || row.attempts > 5) return;
      results.push({ entryId: row.entryId, direction: row.direction, correct: row.correct, attempts: row.attempts });
    }
    return { practiceId: pending.practiceId, results };
  } catch {
    return undefined;
  }
}

function VideoPractice({
  topicId,
  accountId,
  page,
  pages,
  words,
  previousWords,
  priorIncorrectIds,
  request,
  back,
  skip,
  done,
  onRecordMissed,
  onSaved,
}: {
  topicId: string;
  accountId: string | null;
  page: number;
  pages: number;
  words: StudyWord[];
  previousWords: StudyWord[];
  priorIncorrectIds: readonly string[];
  request: RequestFn;
  back: () => void;
  skip: () => void;
  done: () => void;
  onRecordMissed: (summary: PracticeSummary) => void;
  onSaved: (result: PracticeSubmitResult) => void;
}) {
  const pendingKey = `${seenStorageKey(accountId, topicId)}:practice:${page}`;
  const draftKey = practiceDraftKey(accountId, topicId, page);
  const wordLookup = useMemo(() => {
    const map = new Map<string, StudyWord>();
    for (const item of [...previousWords, ...words]) {
      map.set(item.id, item);
    }
    return map;
  }, [previousWords, words]);

  const [initialState] = useState(() => {
    const pending = readPendingPractice(pendingKey);
    const hydrated = pending
      ? undefined
      : hydratePracticeDraft(readPracticeDraft(draftKey, { accountId, topicId, page }), wordLookup);
    const dateKey = hydrated?.dateKey ?? vnTodayDate();
    const attempt = hydrated?.attempt ?? 0;
    const queue =
      hydrated?.queue ??
      generatePracticeQuestions(
        words,
        makePracticeSeed({ accountId, date: dateKey, topicId, page, attempt }),
        previousWords,
        priorIncorrectIds,
      );
    return {
      pending,
      hydrated,
      dateKey,
      attempt,
      practiceId: pending?.practiceId ?? hydrated?.practiceId ?? createPracticeId(),
      queue,
    };
  });

  const [attempt, setAttempt] = useState(initialState.attempt);
  const [practiceId, setPracticeId] = useState(initialState.practiceId);
  const dateKey = initialState.dateKey;
  function makeQuestions(pass: number) {
    return generatePracticeQuestions(
      words,
      makePracticeSeed({ accountId, date: dateKey, topicId, page, attempt: pass }),
      previousWords,
      priorIncorrectIds,
    );
  }
  const [queue, setQueue] = useState<PracticeQuestion[]>(initialState.queue);
  const [cursor, setCursor] = useState(initialState.hydrated?.cursor ?? 0);
  const [selected, setSelected] = useState(initialState.hydrated?.selected ?? "");
  const [checked, setChecked] = useState(initialState.hydrated?.checked ?? false);
  const [records, setRecords] = useState<Record<string, PracticeResult>>(() =>
    initialState.pending
      ? Object.fromEntries(initialState.pending.results.map((row) => [`${row.entryId}|${row.direction}`, row]))
      : (initialState.hydrated?.records ?? {}),
  );
  const [requeuedIds, setRequeuedIds] = useState<string[]>(initialState.hydrated?.requeuedIds ?? []);
  const [phase, setPhase] = useState<"quiz" | "results">(initialState.pending ? "results" : "quiz");
  const [submitState, setSubmitState] = useState<SubmitState>(
    initialState.pending ? { status: "error", message: practiceSaveError } : { status: "idle" },
  );
  const [focusTick, setFocusTick] = useState(1);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const submitAbortRef = useRef<AbortController | null>(null);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const onRecordMissedRef = useRef(onRecordMissed);
  onRecordMissedRef.current = onRecordMissed;

  useEffect(() => () => submitAbortRef.current?.abort(), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: focusTick guarantees heading focus after DOM transition commits.
  useEffect(() => {
    (checked && phase === "quiz" ? feedbackRef.current : headingRef.current)?.focus();
  }, [checked, focusTick, phase, cursor]);

  const summary = useMemo(() => summarizePracticeResults(Object.values(records)), [records]);

  useEffect(() => {
    if (phase !== "quiz" || queue.length === 0) return;
    writePracticeDraft(draftKey, {
      accountId: accountId || "anon",
      topicId,
      page,
      practiceId,
      seed: makePracticeSeed({ accountId, date: dateKey, topicId, page, attempt }),
      attempt,
      dateKey,
      queue: queue.map((item) => ({
        targetId: item.target.id,
        choiceIds: item.choices.map((choice) => choice.id),
        direction: item.direction,
      })),
      cursor,
      selected,
      checked,
      records: Object.values(records),
      requeuedIds,
      score: summary.score,
    });
  }, [
    accountId,
    attempt,
    checked,
    cursor,
    dateKey,
    draftKey,
    page,
    phase,
    practiceId,
    queue,
    records,
    requeuedIds,
    selected,
    summary.score,
    topicId,
  ]);

  const submitResults = useCallback(
    async (payloadToSend: PracticeResult[], idToSend: string) => {
      if (payloadToSend.length === 0 || submitAbortRef.current) return;
      const controller = new AbortController();
      submitAbortRef.current = controller;
      setSubmitState({ status: "saving" });
      try {
        const response = await request(
          `/api/v1/learning/topics/${topicId}/practice-results`,
          decodePracticeSubmitResult,
          {
            method: "POST",
            body: {
              practiceId: idToSend,
              results: payloadToSend,
            },
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;
        try {
          window.sessionStorage.removeItem(pendingKey);
        } catch {
          // Restricted storage leaves the in-memory result available.
        }
        setSubmitState({ status: "saved", response });
        onSavedRef.current(response);
      } catch {
        if (!controller.signal.aborted) {
          setSubmitState({
            status: "error",
            message: practiceSaveError,
          });
        }
      } finally {
        submitAbortRef.current = null;
      }
    },
    [pendingKey, request, topicId],
  );

  function finishPass(finalRecords: Record<string, PracticeResult>) {
    clearPracticeDraft(draftKey);
    const finalSummary = summarizePracticeResults(Object.values(finalRecords));
    onRecordMissedRef.current(finalSummary);
    try {
      window.sessionStorage.setItem(pendingKey, JSON.stringify({ practiceId, results: finalSummary.payload }));
    } catch {
      // The current attempt can still be retried in memory.
    }
    setPhase("results");
    setFocusTick((tick) => tick + 1);
    void submitResults(finalSummary.payload, practiceId);
  }

  function restartWithNewSeed() {
    if (submitState.status !== "saved") return;
    setPracticeId(createPracticeId());
    setAttempt(attempt + 1);
    setQueue(makeQuestions(attempt + 1));
    setCursor(0);
    setSelected("");
    setChecked(false);
    setRecords({});
    setRequeuedIds([]);
    setPhase("quiz");
    setSubmitState({ status: "idle" });
    setFocusTick((tick) => tick + 1);
  }

  const question = queue[cursor];
  if (!question && phase === "quiz") {
    return (
      <section className="study-panel">
        <h1 ref={headingRef} tabIndex={-1}>
          Chưa đủ video để luyện tập
        </h1>
        <p>Cần ít nhất 4 video khác nhau trong chủ đề để tạo câu hỏi 4 lựa chọn.</p>
        <div className="study-footer">
          <button type="button" className="study-button" onClick={back}>
            <ArrowLeft size={18} aria-hidden="true" />
            Về bài học
          </button>
          <button type="button" className="study-button primary" onClick={skip}>
            {page < pages ? "Sang trang kế" : "Hoàn thành"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  if (phase === "results") {
    const saved = submitState.status === "saved" ? submitState.response : undefined;
    const promotedWords = saved
      ? saved.updated.filter((row) => row.promoted).map((row) => wordLookup.get(row.entryId)?.word ?? row.entryId)
      : [];
    const dueWords = saved?.updated
      .filter((row) => row.stage === "REVIEW")
      .map((row) => wordLookup.get(row.entryId)?.word ?? row.entryId) ?? [];
    const needsPracticeWords = saved
      ? saved.updated
          .filter((row) => row.stage === "LEARNING")
          .map((row) => wordLookup.get(row.entryId)?.word ?? row.entryId)
      : summary.words
          .filter((row) => !row.remembered && wordLookup.get(row.entryId)?.stage !== "REVIEW")
          .map((row) => wordLookup.get(row.entryId)?.word ?? row.entryId);
    const localPassedWords = summary.words
      .filter((row) => row.remembered && wordLookup.get(row.entryId)?.stage === "LEARNING")
      .map((row) => wordLookup.get(row.entryId)?.word ?? row.entryId);

    return (
      <section className="study-panel study-finish" data-testid="practice-results">
        <CheckCircle2 size={44} aria-hidden="true" />
        <h1 ref={headingRef} tabIndex={-1}>
          Hoàn thành luyện tập
        </h1>
        <p role="status">
          Bạn trả lời đúng ngay lần đầu <strong>{summary.score}/{summary.total}</strong> từ. Một từ đạt ngưỡng ghi nhớ khi bạn trả lời đúng ngay lần đầu ở mọi câu về từ đó.
        </p>

        {submitState.status === "saving" && (
          <p className="study-save-status" role="status">
            Đang lưu kết quả luyện tập…
          </p>
        )}

        {submitState.status === "error" && (
          <div className="study-save-error" role="alert">
            <AlertCircle size={20} aria-hidden="true" />
            <div>
              <p>{submitState.message}</p>
              <button
                type="button"
                className="study-button primary"
                onClick={() => void submitResults(summary.payload, practiceId)}
              >
                <RefreshCw size={16} aria-hidden="true" />
                Thử lưu lại
              </button>
            </div>
          </div>
        )}

        {saved?.replayed && (
          <p className="study-note" role="status">
            Kết quả lượt luyện tập này đã được ghi nhận trước đó (không ghi trùng).
          </p>
        )}

        <div className="study-result-groups">
          {saved ? (
            <>
              {promotedWords.length > 0 && (
                <div className="study-result-group promoted" data-testid="practice-promoted">
                  <h2>Vừa được ghi nhớ ({promotedWords.length} từ)</h2>
                  <ul>
                    {promotedWords.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>
              )}
              {needsPracticeWords.length > 0 && (
                <div className="study-result-group review" data-testid="practice-needs-review">
                  <h2>Chưa đạt – luyện thêm ({needsPracticeWords.length} từ)</h2>
                  <ul>
                    {needsPracticeWords.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>
              )}
              {dueWords.length > 0 && (
                <div className="study-result-group review">
                  <h2>Cần ôn ({dueWords.length} từ)</h2>
                  <ul>
                    {dueWords.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>
              )}
              {promotedWords.length === 0 && needsPracticeWords.length === 0 && dueWords.length === 0 && (
                <p className="study-note">Tất cả các từ trong lượt này đã ở trạng thái Đã nhớ.</p>
              )}
            </>
          ) : (
            <>
              {localPassedWords.length > 0 && (
                <div className="study-result-group promoted">
                  <h2>Đạt ngưỡng ghi nhớ ({localPassedWords.length} từ)</h2>
                  <ul>
                    {localPassedWords.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>
              )}
              {needsPracticeWords.length > 0 && (
                <div className="study-result-group review">
                  <h2>Chưa đạt – luyện thêm ({needsPracticeWords.length} từ)</h2>
                  <ul>
                    {needsPracticeWords.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        <div className="study-footer">
          <button type="button" className="study-button" disabled={submitState.status !== "saved"} onClick={restartWithNewSeed}>
            <RotateCcw size={18} aria-hidden="true" />
            Làm lại
          </button>
          <button
            type="button"
            className="study-button primary"
            disabled={submitState.status === "saving"}
            onClick={done}
          >
            {page < pages ? "Tiếp tục học" : "Hoàn thành chủ đề"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  const recordKey = `${question.target.id}|${question.direction}`;
  const currentRecord = records[recordKey];
  const currentAttempts = currentRecord?.attempts ?? 0;
  const isRetryQuestion = requeuedIds.includes(question.target.id);
  const answer = question.choices.find((choice) => choice.id === selected);
  const correct = selected === question.target.id;
  const hasMoreInQueue = cursor < queue.length - 1;
  const isWordToVideo = question.direction === "WORD_TO_VIDEO";

  function selectChoice(choiceId: string) {
    if (!checked && question.choices.some((choice) => choice.id === choiceId)) {
      setSelected(choiceId);
    }
  }

  function checkAnswer() {
    if (!selected || checked) return;
    setChecked(true);
    setRecords((prev) => {
      const existing = prev[recordKey];
      return {
        ...prev,
        [recordKey]: {
          entryId: question.target.id,
          direction: question.direction,
          attempts: Math.min(5, (existing?.attempts ?? 0) + 1),
          correct,
        },
      };
    });
  }

  function retryNow() {
    setChecked(false);
    setSelected("");
    setFocusTick((tick) => tick + 1);
  }

  function requeueCurrentQuestion() {
    const remaining = retryIncorrectQuestions(queue.slice(cursor), [question.target.id]);
    setQueue([...queue.slice(0, cursor), ...remaining]);
    setRequeuedIds((prev) => (prev.includes(question.target.id) ? prev : [...prev, question.target.id]));
    setChecked(false);
    setSelected("");
    setFocusTick((tick) => tick + 1);
  }

  function nextQuestion() {
    if (cursor + 1 >= queue.length) {
      finishPass(records);
    } else {
      setCursor(cursor + 1);
      setSelected("");
      setChecked(false);
      setFocusTick((tick) => tick + 1);
    }
  }

  return (
    <>
      <section className="study-panel" data-testid="practice-question" data-direction={question.direction}>
        <div className="study-practice-heading">
          <div className="study-practice-tags">
            <span className="study-pill">
              <Puzzle size={15} aria-hidden="true" />
              {isWordToVideo ? "Luyện tập · Từ → Video" : "Luyện tập · Video → Nghĩa"}
            </span>
            {isRetryQuestion && <span className="study-retry-pill">Luyện lại câu sai</span>}
          </div>
          <span>
            Câu {cursor + 1} / {queue.length}
          </span>
        </div>

        {isWordToVideo ? (
          <>
            <div className="study-prompt">
              <p>Hãy chọn video ký hiệu đúng với từ:</p>
              <h1 ref={headingRef} tabIndex={-1}>
                {question.target.word}
              </h1>
            </div>
            <h2 className="study-answer-title">Ô đáp án của bạn</h2>
            <section
              aria-label="Video đáp án của bạn"
              className={`study-drop ${answer ? "selected" : ""}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                selectChoice(event.dataTransfer.getData("text/plain"));
              }}
            >
              {answer ? (
                <>
                  <strong className="study-answer-label">
                    <Check size={20} aria-hidden="true" />
                    Đã chọn Video {String.fromCharCode(65 + question.choices.indexOf(answer))}
                  </strong>
                  {answer.videoPath && (
                    <div className="study-answer-video">
                      <SignVideo
                        key={`ans-${cursor}-${answer.id}-${attempt}`}
                        src={answer.videoPath}
                        poster={answer.posterPath}
                        label={`Video đáp án ${String.fromCharCode(65 + question.choices.indexOf(answer))}`}
                        maskAnswer={answerMaskKindForWord(answer)}
                      />
                    </div>
                  )}
                  {!checked && <span>Chọn hoặc kéo video khác vào đây để thay đổi đáp án</span>}
                </>
              ) : (
                <button
                  type="button"
                  className="study-drop-empty"
                  onClick={() => document.getElementById("study-choices")?.focus()}
                >
                  <GripVertical size={28} aria-hidden="true" />
                  <strong>Kéo và thả video đúng vào đây</strong>
                  <span>Hoặc nhấn nút “Chọn” trên video bạn muốn ghép</span>
                </button>
              )}
            </section>
          </>
        ) : (
          <div className="study-prompt study-prompt-video-mode">
            <p>Xem video ký hiệu và chọn từ đúng bên dưới:</p>
            <h1 ref={headingRef} tabIndex={-1}>
              Ký hiệu trong video này là từ nào?
            </h1>
            {question.target.videoPath && (
              <div className="study-prompt-video">
                <SignVideo
                  key={`prompt-${cursor}-${question.target.id}-${attempt}`}
                  src={question.target.videoPath}
                  poster={question.target.posterPath}
                  label="Video ký hiệu câu hỏi"
                  maskAnswer={answerMaskKindForWord(question.target)}
                />
              </div>
            )}
          </div>
        )}

        {checked && (
          <p ref={feedbackRef} tabIndex={-1} className={`study-feedback ${correct ? "correct" : ""}`} role="status">
            {correct
              ? "Chính xác! Bạn đã chọn đúng ký hiệu."
              : hasMoreInQueue
                ? "Chưa đúng. Bạn có thể thử lại ngay hoặc xếp câu này xuống cuối lượt."
                : "Chưa đúng. Hãy quan sát lại ký hiệu rồi thử lại."}
          </p>
        )}
      </section>

      <section className="study-panel" id="study-choices" tabIndex={-1}>
        <div className="study-practice-heading">
          <h2>{isWordToVideo ? "Chọn hoặc kéo video ký hiệu đúng" : "Chọn từ tương ứng với video"}</h2>
          <span>{question.choices.length} lựa chọn</span>
        </div>

        {isWordToVideo ? (
          <div className="study-choices">
            {question.choices.map((choice, position) => {
              const letter = String.fromCharCode(65 + position);
              return (
                <article
                  key={`${cursor}-${choice.id}-${attempt}`}
                  className={`study-choice ${choice.id === selected ? "active" : ""}`}
                >
                  <div className="study-choice-video">
                    <span className="study-media-tag">Video {letter}</span>
                    <SignVideo
                      src={choice.videoPath as string}
                      poster={choice.posterPath}
                      label={`Lựa chọn video ${letter}`}
                      maskAnswer={answerMaskKindForWord(choice)}
                    />
                  </div>
                  <div className="study-choice-footer">
                    <span
                      className="study-drag-handle"
                      data-testid={`drag-choice-${letter}`}
                      draggable={!checked}
                      aria-hidden="true"
                      onDragStart={(event) => {
                        if (checked) return;
                        event.dataTransfer.setData("text/plain", choice.id);
                        event.dataTransfer.effectAllowed = "copy";
                      }}
                    >
                      <GripVertical size={18} aria-hidden="true" />
                      Kéo vào ô đáp án
                    </span>
                    <button
                      type="button"
                      disabled={checked}
                      aria-pressed={choice.id === selected}
                      className="study-pill"
                      onClick={() => selectChoice(choice.id)}
                    >
                      {choice.id === selected ? "Đã chọn" : "Chọn"}
                      <span className="sr-only"> Video {letter}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="study-text-choices" data-testid="study-text-choices">
            {question.choices.map((choice, position) => {
              const letter = String.fromCharCode(65 + position);
              const def = usableDefinition(choice.definition);
              const isSelected = choice.id === selected;
              const tone =
                checked && isSelected ? (correct ? " is-correct" : " is-wrong") : "";
              return (
                <button
                  key={`${cursor}-${choice.id}-${attempt}`}
                  type="button"
                  disabled={checked}
                  aria-pressed={isSelected}
                  className={`study-text-choice${isSelected ? " active" : ""}${tone}`}
                  onClick={() => selectChoice(choice.id)}
                >
                  <span className="study-choice-letter" aria-hidden="true">
                    {letter}
                  </span>
                  <span className="study-choice-copy">
                    <strong>{choice.word}</strong>
                    {def && <span className="study-choice-def">{def}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <footer className="study-footer">
          <div className="study-footer-group">
            <button type="button" className="study-button" onClick={back}>
              <ArrowLeft size={18} aria-hidden="true" />
              Về bài học
            </button>
            <button type="button" className="study-button study-button-subtle" onClick={skip}>
              Để sau
            </button>
          </div>
          <div className="study-footer-group">
            {!checked ? (
              <button type="button" className="study-button primary" disabled={!selected} onClick={checkAnswer}>
                Kiểm tra đáp án
                <Check size={18} aria-hidden="true" />
              </button>
            ) : correct ? (
              <button type="button" className="study-button primary" onClick={nextQuestion}>
                {cursor + 1 === queue.length ? "Xem kết quả" : "Câu tiếp theo"}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            ) : (
              <>
                {hasMoreInQueue ? (
                  <button type="button" className="study-button" onClick={requeueCurrentQuestion}>
                    Xếp cuối lượt
                  </button>
                ) : (
                  currentAttempts >= 2 && (
                    <button type="button" className="study-button" onClick={nextQuestion}>
                      Bỏ qua câu này
                    </button>
                  )
                )}
                <button type="button" className="study-button primary" onClick={retryNow}>
                  Thử lại
                  <RotateCcw size={18} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </footer>
        <p className="study-note">
          Hoàn thành luyện tập để xác nhận ghi nhớ các từ trên trang này. Chọn “Để sau” nếu bạn muốn xem tiếp trang kế trước.
        </p>
      </section>
    </>
  );
}

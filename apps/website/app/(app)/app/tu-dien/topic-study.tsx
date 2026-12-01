"use client";

import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	BookOpen,
	Camera,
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
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import { ImageLightbox, type LightboxImage, safeLightboxImageSrc } from "../../../../components/ui-app/image-lightbox";
import { SignVideo } from "../../../../components/ui/sign-video";
import { record } from "../../../../lib/auth-session";
import {
	buildBypassAttemptPayload,
	type CameraAttemptVerdict,
	type CameraPolicy,
	DEFAULT_CAMERA_POLICY,
	generateAttemptId,
	getCameraPolicy,
	submitCameraAttempt,
} from "../../../../lib/camera-practice-api";
import { AI_DRAFT_TRANSPARENCY_LABEL, isAiDraftContent } from "../../../../lib/content-review-api";
import { splitSource } from "../../../../lib/learning-text";
import {
	buildPracticeQueue,
	classifyPracticeError,
	clearPracticeSessionId,
	completePracticeSession,
	getPracticeSession,
	MAX_PRACTICE_ATTEMPTS,
	type PracticeAnswerPayload,
	type PracticeAnswerVerdict,
	type PracticeCompletionResult,
	type PracticeErrorInfo,
	type PracticeSession,
	practiceSessionStorageKey,
	practiceVideoMask,
	readPracticeSessionId,
	startPracticeSession,
	submitPracticeAnswer,
	submitPracticeCameraResult,
	type CameraSessionQuestion,
	writePracticeSessionId,
} from "../../../../lib/practice-session-api";
import {
	classifySentenceError,
	fetchTopicSentences,
	pickPracticeSentenceUnits,
	type SentenceAnswerVerdict,
	type SentenceErrorInfo,
	type SentenceExerciseData,
	type SentenceUnitItem,
	startSentenceExercise,
	submitSentenceAnswer,
	topicSentencesHref,
} from "../../../../lib/sentence-api";
import { LearningError, LearningPager } from "./learn-controls";

const CameraPracticePanel = dynamic(
	() => import("./camera-practice/camera-practice-panel").then((mod) => mod.CameraPracticePanel),
	{
		ssr: false,
		loading: () => (
			<section className="study-panel" role="status" aria-label="Đang chuẩn bị bước thực hành camera">
				<span className="app-skeleton-line app-skeleton-title" />
				<span className="app-skeleton-line app-skeleton-mid" />
			</section>
		),
	},
);
import {
	decodeTopic,
	readStudyPosition,
	resolveResumeTarget,
	stageLabels,
	type StudyPosition,
	studyPositionKey,
	topicPageUrl,
	writeStudyPosition,
} from "./learn-data";
import { LearningPhoto } from "./learn-preview";
import {
	firstLessonForPolicy,
	hasCameraPracticeStep,
	isLessonUnlockedForPolicy,
	isWordCameraCleared,
	isWordSeen,
	lessonCopy,
	nextLessonButtonLabel,
	readSeenIds,
	seenStorageKey,
	type StudyWord,
} from "./study-model";
import "./topic-study.css";

type Topic = NonNullable<ReturnType<typeof decodeTopic>>;
type RequestFn = ReturnType<typeof useAppAccount>["request"];
const EMPTY_WORDS: StudyWord[] = [];
const RATE_LIMIT_COOLDOWN_MS = 2_000;

function writeSeenIds(storageKey: string, ids: ReadonlySet<string>) {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(storageKey, JSON.stringify([...ids]));
	} catch {
		// Local seen state is best-effort when storage is restricted.
	}
}

function makeSeedSalt() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`.slice(0, 32);
}

type TopicStudyProps = {
	id: string;
	initialPage?: number;
	initialWordId?: string;
	initialStep?: "WATCH" | "CAMERA";
};

export default function TopicStudy(props: TopicStudyProps) {
	const { id: accountId, request } = useAppAccount();
	return <TopicStudySession key={seenStorageKey(accountId, props.id)} {...props} accountId={accountId} request={request} />;
}

function TopicStudySession({
	id,
	initialPage,
	initialWordId,
	initialStep,
	accountId,
	request,
}: TopicStudyProps & {
	accountId: string | null;
	request: RequestFn;
}) {
	const storageKey = seenStorageKey(accountId, id);
	const positionKey = studyPositionKey(accountId, id);
	const [seenIds, setSeenIds] = useState<Set<string>>(() => readSeenIds(storageKey));
	const savedPositionPending = useRef<StudyPosition | undefined>(
		!initialPage && !initialWordId ? readStudyPosition(positionKey, accountId) : undefined,
	);
	const [page, setPage] = useState(() => {
		if (initialPage && initialPage >= 1) return initialPage;
		return savedPositionPending.current?.page ?? 1;
	});
	const [revision, setRevision] = useState(0);
	const [policyRevision, setPolicyRevision] = useState(0);
	const [cameraPolicy, setCameraPolicy] = useState<CameraPolicy>(DEFAULT_CAMERA_POLICY);
	const [data, setData] = useState<Topic>();
	const cachedWordsRef = useRef<Map<string, StudyWord>>(new Map());
	const [selected, setSelected] = useState("");
	const [lessonStep, setLessonStep] = useState<"WATCH" | "CAMERA">("WATCH");
	const [advancingNoTemplate, setAdvancingNoTemplate] = useState(false);
	const [practice, setPractice] = useState(false);
	const [resumeSessionId, setResumeSessionId] = useState<string | undefined>(undefined);
	const [unavailablePages, setUnavailablePages] = useState<ReadonlySet<number>>(() => new Set());
	const [finished, setFinished] = useState(false);
	const [busy, setBusy] = useState(true);
	const [error, setError] = useState("");
	const [unresolvedWordMessage, setUnresolvedWordMessage] = useState("");
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
	const [stepsExpanded, setStepsExpanded] = useState(false);
	const [tipOpen, setTipOpen] = useState(false);
	const [activeFrame, setActiveFrame] = useState(0);
	const [lightboxOpen, setLightboxOpen] = useState(false);
	const [focusTick, setFocusTick] = useState(0);

	const resume = useRef(!initialPage && !initialWordId);
	const initialWordPending = useRef(initialWordId);
	const initialStepPending = useRef(initialStep);
	const prefetchedTopicRef = useRef<{ page: number; topic: Topic; policy: CameraPolicy } | null>(null);
	const previousPage = useRef(false);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const stepsToggleRef = useRef<HTMLButtonElement>(null);
	const zoomButtonRef = useRef<HTMLButtonElement>(null);
	const refreshAbortRef = useRef<AbortController | null>(null);
	const seenIdsRef = useRef(seenIds);
	seenIdsRef.current = seenIds;

	useEffect(() => () => refreshAbortRef.current?.abort(), []);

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

	// biome-ignore lint/correctness/useExhaustiveDependencies: revision/policyRevision explicitly retry reads after failure or scorer update.
	useEffect(() => {
		refreshAbortRef.current?.abort();
		refreshAbortRef.current = null;
		const controller = new AbortController();
		setBusy(true);
		setError("");
		setUnresolvedWordMessage("");
		void (async () => {
			const prefetched = prefetchedTopicRef.current?.page === page ? prefetchedTopicRef.current : null;
			prefetchedTopicRef.current = null;
			const [loadedTopic, loadedPolicy] = prefetched
				? [prefetched.topic, prefetched.policy]
				: await Promise.all([
						request(topicPageUrl(id, page, "ALL"), decodeTopic, { signal: controller.signal }),
						getCameraPolicy(request, controller.signal).catch(() => DEFAULT_CAMERA_POLICY),
					]);
			let topic = loadedTopic;
			if (!topic.enrolled && topic.total > 0) {
				await request(`/api/v1/learning/topics/${id}/start`, record, { method: "POST", signal: controller.signal });
				topic = { ...topic, enrolled: true };
			}
			if (controller.signal.aborted) return;

			setCameraPolicy(loadedPolicy);
			const gateRequired = loadedPolicy.requiredForProgress;

			for (const item of topic.items) {
				cachedWordsRef.current.set(item.id, item);
			}

			if (page > topic.pages) {
				resume.current = false;
				savedPositionPending.current = undefined;
				const fallback = initialWordPending.current
					? 1
					: typeof topic.resumePage === "number" && topic.resumePage >= 1 && topic.resumePage <= topic.pages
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
					requiredForProgress: gateRequired,
					cameraPolicy: loadedPolicy,
				});
				if (decision.action === "redirect") {
					setPage(decision.page);
					return;
				}
				resolvedSelected = decision.wordId;
			}

			const requestedWord = initialWordPending.current;
			const requestedStep = initialStepPending.current;
			if (requestedWord) {
				const requestedIdx = topic.items.findIndex((item) => item.id === requestedWord);
				if (requestedIdx < 0) {
					for (let candidatePage = 1; candidatePage <= topic.pages; candidatePage += 1) {
						if (candidatePage === page) continue;
						const candidate = await request(topicPageUrl(id, candidatePage, "ALL"), decodeTopic, {
							signal: controller.signal,
						});
						if (controller.signal.aborted) return;
						for (const item of candidate.items) {
							cachedWordsRef.current.set(item.id, item);
						}
						if (candidate.items.some((item) => item.id === requestedWord)) {
							prefetchedTopicRef.current = { page: candidatePage, topic: candidate, policy: loadedPolicy };
							setPage(candidatePage);
							return;
						}
					}
					setData(topic);
					setSelected("");
					previousPage.current = false;
					setLessonStep("WATCH");
					setResumeSessionId(undefined);
					setPractice(false);
					setFinished(false);
					setStepsExpanded(false);
					setTipOpen(false);
					setActiveFrame(0);
					setLightboxOpen(false);
					setMobileMenuOpen(true);
					setUnresolvedWordMessage(
						requestedStep === "CAMERA"
							? "Không tìm thấy từ cần thực hành camera trong chủ đề này. Hãy chọn bài trong danh sách bài học."
							: "Không tìm thấy bài học được yêu cầu trong chủ đề này. Hãy chọn bài trong danh sách bài học.",
					);
					return;
				}
				if (!isLessonUnlockedForPolicy(topic.items, requestedIdx, currentSeen, gateRequired, loadedPolicy)) {
					setData(topic);
					setSelected("");
					previousPage.current = false;
					setLessonStep("WATCH");
					setResumeSessionId(undefined);
					setPractice(false);
					setFinished(false);
					setStepsExpanded(false);
					setTipOpen(false);
					setActiveFrame(0);
					setLightboxOpen(false);
					setMobileMenuOpen(true);
					setUnresolvedWordMessage(
						requestedStep === "CAMERA"
							? "Từ này chưa mở khóa. Hãy hoàn thành các bài trước trong danh sách để mở thực hành camera."
							: "Từ này chưa mở khóa. Hãy hoàn thành các bài trước trong danh sách bài học.",
					);
					return;
				}
				initialWordPending.current = undefined;
				initialStepPending.current = undefined;
				setData(topic);
				setSelected(requestedWord);
				previousPage.current = false;
				const nextWordObj = topic.items[requestedIdx];
				setLessonStep(
					requestedStep === "CAMERA" && hasCameraPracticeStep(nextWordObj, loadedPolicy)
						? "CAMERA"
						: "WATCH",
				);
				setResumeSessionId(undefined);
				setPractice(false);
				setFinished(false);
				setStepsExpanded(false);
				setTipOpen(false);
				setActiveFrame(0);
				setLightboxOpen(false);
				return;
			}

			initialStepPending.current = undefined;
			const pageAllReady =
				topic.items.length > 0 &&
				(gateRequired
					? topic.items.every((item) => item.unlocked !== false && isWordCameraCleared(item, loadedPolicy))
					: topic.items.every((item) => isWordSeen(item, currentSeen)));
			const storedSessionId =
				pageAllReady && !previousPage.current
					? readPracticeSessionId(practiceSessionStorageKey(accountId, id, page), { accountId, topicId: id, page })
					: undefined;

			setData(topic);
			let nextSelectedId = "";
			if (
				previousPage.current &&
				isLessonUnlockedForPolicy(topic.items, topic.items.length - 1, currentSeen, gateRequired, loadedPolicy)
			) {
				nextSelectedId = topic.items.at(-1)?.id ?? "";
			} else if (resolvedSelected !== undefined) {
				nextSelectedId = resolvedSelected;
			} else {
				nextSelectedId = firstLessonForPolicy(topic.items, currentSeen, gateRequired, loadedPolicy);
			}
			setSelected(nextSelectedId);
			previousPage.current = false;
			setLessonStep("WATCH");
			setResumeSessionId(storedSessionId);
			setPractice(Boolean(storedSessionId));
			setFinished(false);
			setStepsExpanded(false);
			setTipOpen(false);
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
	}, [accountId, id, page, policyRevision, revision, request]);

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
	const rawIndex = words.findIndex((item) => item.id === selected);
	const index = Math.max(0, rawIndex);
	const word = rawIndex >= 0 ? words[rawIndex] : undefined;
	const copy = word ? lessonCopy(word) : undefined;
	const guidance = word ? splitSource(word.notes).note : "";

	const requiredForProgress = cameraPolicy.requiredForProgress;
	const scoreThresholdPoints = Math.round(cameraPolicy.thresholds.score * 100);
	const hasPractice = words.length > 0 && !unavailablePages.has(page);
	const wordUnlocked = Boolean(
		word && isLessonUnlockedForPolicy(words, index, seenIds, requiredForProgress, cameraPolicy),
	);
	const hasCameraPath = Boolean(word && hasCameraPracticeStep(word, cameraPolicy));
	const wordCameraCleared = Boolean(word && isWordCameraCleared(word, cameraPolicy));
	const needsCameraStep = Boolean(hasCameraPath && !wordCameraCleared);
	const pageSeenComplete = words.length > 0 && words.every((item) => isWordSeen(item, seenIds));
	const pageReadyForPractice =
		words.length > 0 &&
		pageSeenComplete &&
		(!requiredForProgress ||
			words.every((item) => item.unlocked !== false && isWordCameraCleared(item, cameraPolicy)));
	const canAdvanceAfterCamera = Boolean(
		word && wordUnlocked && (!requiredForProgress || !hasCameraPath || wordCameraCleared),
	);
	const canAdvanceCurrent = Boolean(
		word &&
			wordUnlocked &&
			!advancingNoTemplate &&
			(lessonStep === "WATCH"
				? needsCameraStep || !hasCameraPath || canAdvanceAfterCamera
				: canAdvanceAfterCamera),
	);
	const canGoPrev = Boolean(
		word &&
			(lessonStep === "CAMERA" ||
				!(
					(index === 0 && page === 1) ||
					(index > 0 && !isLessonUnlockedForPolicy(words, index - 1, seenIds, requiredForProgress, cameraPolicy))
				)),
	);
	const complete = data?.summary.remembered ?? 0;
	const total = data?.summary.total ?? 0;
	const percent = total ? Math.round((complete / total) * 100) : 0;
	const offset = (page - 1) * 10;

	const wordLookup = useMemo(() => {
		const map = new Map<string, StudyWord>(cachedWordsRef.current);
		for (const item of words) map.set(item.id, item);
		return map;
	}, [words]);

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

	function openPractice() {
		const storedId = readPracticeSessionId(practiceSessionStorageKey(accountId, id, page), {
			accountId,
			topicId: id,
			page,
		});
		setResumeSessionId(storedId);
		setPractice(true);
		setFinished(false);
		setMobileMenuOpen(false);
	}

	function choose(wordId: string) {
		const targetIndex = words.findIndex((item) => item.id === wordId);
		if (!isLessonUnlockedForPolicy(words, targetIndex, seenIds, requiredForProgress, cameraPolicy)) return;
		initialWordPending.current = undefined;
		initialStepPending.current = undefined;
		setUnresolvedWordMessage("");
		clearPracticeSessionId(practiceSessionStorageKey(accountId, id, page));
		setResumeSessionId(undefined);
		setSelected(wordId);
		setLessonStep("WATCH");
		setPractice(false);
		setFinished(false);
		setError("");
		setStepsExpanded(false);
		setTipOpen(false);
		setActiveFrame(0);
		setLightboxOpen(false);
		setMobileMenuOpen(false);
		setFocusTick((tick) => tick + 1);
	}

	const handleCameraAttemptConfirmed = useCallback(
		(entryId: string, verdict: CameraAttemptVerdict) => {
			setData((current) => {
				if (!current) return current;
				const updated = current.items.map((item) => {
					if (item.id !== entryId) return item;
					const nextCameraStatus =
						item.cameraStatus === "PASSED" || verdict.passed
							? ("PASSED" as const)
							: verdict.bypass && verdict.unlocked && !hasCameraPracticeStep(item, cameraPolicy)
								? ("BYPASSED" as const)
								: (item.cameraStatus ?? "NONE");
					return { ...item, cameraStatus: nextCameraStatus };
				});
				const entryIndex = updated.findIndex((item) => item.id === entryId);
				if (!verdict.unlocked || entryIndex < 0) {
					for (const item of updated) cachedWordsRef.current.set(item.id, item);
					return { ...current, items: updated };
				}
				let prevUnlockedAndCleared = false;
				const items = updated.map((item, idx) => {
					if (idx < entryIndex) return item;
					if (idx === entryIndex) {
						const currentUnlocked = item.unlocked !== false;
						prevUnlockedAndCleared = currentUnlocked && isWordCameraCleared(item, cameraPolicy);
						return item;
					}
					const nextUnlocked = item.unlocked === true || prevUnlockedAndCleared;
					prevUnlockedAndCleared = nextUnlocked && isWordCameraCleared(item, cameraPolicy);
					return nextUnlocked && item.unlocked !== true ? { ...item, unlocked: true } : item;
				});
				for (const item of items) cachedWordsRef.current.set(item.id, item);
				return { ...current, items };
			});
		},
		[cameraPolicy],
	);

	const handleReviewSample = useCallback(() => {
		setLessonStep("WATCH");
		setFocusTick((tick) => tick + 1);
	}, []);

	function advanceAfterPractice() {
		clearPracticeSessionId(practiceSessionStorageKey(accountId, id, page));
		setResumeSessionId(undefined);
		setLessonStep("WATCH");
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

	function handlePrevLesson() {
		if (!canGoPrev) return;
		if (lessonStep === "CAMERA") {
			setLessonStep("WATCH");
			setFocusTick((tick) => tick + 1);
			return;
		}
		if (index > 0) choose(words[index - 1].id);
		else if (page > 1) {
			previousPage.current = true;
			setLessonStep("WATCH");
			setData(undefined);
			setPage(page - 1);
		}
	}

	async function handleNextLesson() {
		if (!word || !isLessonUnlockedForPolicy(words, index, seenIds, requiredForProgress, cameraPolicy)) return;
		if (lessonStep === "WATCH" && needsCameraStep) {
			markWordSeen(word);
			setLessonStep("CAMERA");
			setFocusTick((tick) => tick + 1);
			return;
		}
		const nextSeen = markWordSeen(word);
		let unlockedNext =
			index + 1 < words.length &&
			isLessonUnlockedForPolicy(words, index + 1, nextSeen, requiredForProgress, cameraPolicy);
		if (
			!hasCameraPath &&
			!word.cameraExempt &&
			requiredForProgress &&
			!isWordCameraCleared(word, cameraPolicy) &&
			cameraPolicy.bypassReasons.includes("NO_TEMPLATE")
		) {
			setAdvancingNoTemplate(true);
			try {
				const payload = buildBypassAttemptPayload({
					attemptId: generateAttemptId(),
					entryId: word.id,
					bypassReason: "NO_TEMPLATE",
					templateVersion: "none",
					policy: cameraPolicy,
				});
				const verdict = await submitCameraAttempt(request, id, payload);
				handleCameraAttemptConfirmed(word.id, { ...verdict, attemptId: payload.attemptId });
				if (verdict.unlocked) unlockedNext = true;
			} catch {
				// Proceed quietly if the server already auto-exempts no-template entries.
			} finally {
				setAdvancingNoTemplate(false);
			}
		} else if (hasCameraPath && requiredForProgress && !isWordCameraCleared(word, cameraPolicy)) {
			return;
		}

		setError("");
		setLessonStep("WATCH");
		setStepsExpanded(false);
		setTipOpen(false);
		setActiveFrame(0);
		setLightboxOpen(false);

		if (index + 1 < words.length) {
			const nextWord = words[index + 1];
			if (unlockedNext) {
				setSelected(nextWord.id);
				setPractice(false);
				setFinished(false);
				setFocusTick((tick) => tick + 1);
			}
			return;
		}

		const remainingPending = words.find((item) =>
			item.id !== word.id &&
			(requiredForProgress
				? hasCameraPracticeStep(item, cameraPolicy) && !isWordCameraCleared(item, cameraPolicy)
				: !isWordSeen(item, nextSeen)),
		);
		if (remainingPending) {
			setSelected(remainingPending.id);
			setPractice(false);
			setFocusTick((tick) => tick + 1);
			return;
		}

		if (hasPractice) {
			openPractice();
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

	const handlePracticeUnavailable = useCallback(() => {
		setUnavailablePages((prev) => {
			if (prev.has(page)) return prev;
			const next = new Set(prev);
			next.add(page);
			return next;
		});
	}, [page]);

	const handlePracticeCompleted = useCallback(
		(result: PracticeCompletionResult) => {
			const updatedById = new Map(result.updated.map((row) => [row.entryId, row]));

			for (const [entryId, cached] of cachedWordsRef.current.entries()) {
				const row = updatedById.get(entryId);
				if (row) cachedWordsRef.current.set(entryId, { ...cached, stage: row.stage });
			}

			setData((current) => {
				if (!current) return current;
				const nextSummary = { ...current.summary };
				const onPageIds = new Set<string>();
				const items = current.items.map((item) => {
					onPageIds.add(item.id);
					const row = updatedById.get(item.id);
					if (!row) return item;
					if (item.stage !== row.stage) {
						const before = item.stage === "LEARNING" ? "learning" : item.stage === "REVIEW" ? "review" : "remembered";
						const after = row.stage === "LEARNING" ? "learning" : row.stage === "REVIEW" ? "review" : "remembered";
						nextSummary[before] -= 1;
						nextSummary[after] += 1;
					}
					return { ...item, stage: row.stage };
				});
				const offPagePromoted = result.updated.filter((row) => row.promoted && !onPageIds.has(row.entryId)).length;
				nextSummary.learning -= offPagePromoted;
				nextSummary.remembered += offPagePromoted;
				return {
					...current,
					items,
					summary: {
						...nextSummary,
						learning: Math.max(0, nextSummary.learning),
						review: Math.max(0, nextSummary.review),
						remembered: Math.min(nextSummary.total, Math.max(0, nextSummary.remembered)),
					},
				};
			});

			// Refresh topic progress from server quietly without disrupting the results view.
			refreshAbortRef.current?.abort();
			const controller = new AbortController();
			refreshAbortRef.current = controller;
			void request(topicPageUrl(id, page, "ALL"), decodeTopic, { signal: controller.signal })
				.then((fresh) => {
					if (controller.signal.aborted) return;
					for (const item of fresh.items) cachedWordsRef.current.set(item.id, item);
					setData(fresh);
				})
				.catch(() => {
					// Keep the already-applied completion stages when background refresh fails.
				});
		},
		[id, page, request],
	);

	const primaryButtonText = nextLessonButtonLabel({
		isLastOnPage: index === words.length - 1,
		hasPractice,
		hasNextPage: page < (data?.pages ?? 1),
	});

	const lessonPosition = offset + index + 1;
	const lessonTotal = total || words.length;

	const navHandlersRef = useRef({
		canGoPrev,
		canAdvanceCurrent,
		prev: handlePrevLesson,
		next: () => void handleNextLesson(),
	});
	navHandlersRef.current = {
		canGoPrev,
		canAdvanceCurrent,
		prev: handlePrevLesson,
		next: () => void handleNextLesson(),
	};

	useEffect(() => {
		if (busy || practice || finished || lightboxOpen || !word) return;
		function onKeyDown(event: KeyboardEvent) {
			if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
			if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
			const target = event.target as HTMLElement | null;
			if (target) {
				const tag = target.tagName;
				if (
					tag === "INPUT" ||
					tag === "TEXTAREA" ||
					tag === "SELECT" ||
					tag === "VIDEO" ||
					tag === "AUDIO" ||
					target.isContentEditable ||
					target.closest('[role="dialog"]')
				) {
					return;
				}
			}
			if (
				document.querySelector(
					'[data-testid="camera-practice-panel"][data-phase="countdown"], [data-testid="camera-practice-panel"][data-phase="recording"]',
				)
			) {
				return;
			}
			if (event.key === "ArrowLeft" && navHandlersRef.current.canGoPrev) {
				event.preventDefault();
				navHandlersRef.current.prev();
			} else if (event.key === "ArrowRight" && navHandlersRef.current.canAdvanceCurrent) {
				event.preventDefault();
				navHandlersRef.current.next();
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [busy, finished, lightboxOpen, practice, word]);

	const currentStageBadge = word
		? word.stage === "REMEMBERED"
			? { label: stageLabels.REMEMBERED, tone: "remembered" }
			: word.stage === "REVIEW"
				? { label: stageLabels.REVIEW, tone: "review" }
				: seenIds.has(word.id)
					? { label: "Đã xem", tone: "seen" }
					: { label: stageLabels.LEARNING, tone: "learning" }
		: undefined;

	const phaseIndicator =
		word && hasCameraPath
			? lessonStep === "CAMERA"
				? wordCameraCleared
					? { label: "Đã đạt camera", tone: "cleared" }
					: { label: "Bước 2/2 · Thực hành camera", tone: "watch" }
				: wordCameraCleared
					? { label: "Đã đạt camera", tone: "cleared" }
					: { label: "Bước 1/2 · Xem video", tone: "watch" }
			: undefined;

	return (
		<div className={`topic-study${!busy && data && words.length > 0 && !finished && !practice && !unresolvedWordMessage && word ? " has-sticky-bar" : ""}`} data-testid="topic-study">
			<AppHeaderContent title="Đang học" />
			<header className="study-header">
				<AppLink href={`/app/tu-dien/chu-de/${id}`} className="study-back">
					<ArrowLeft size={18} aria-hidden="true" />
					<span className="study-back-name">{data?.name ?? "Bài học chủ đề"}</span>
				</AppLink>
				<div className="study-header-meta">
					<span className="study-pill">
						{practice ? "Luyện tập" : unresolvedWordMessage ? `Trang ${page}/${data?.pages ?? 1}` : `${lessonPosition}/${lessonTotal}`}
					</span>
					<span className="study-header-percent">
						Đã nhớ <strong>{percent}%</strong>
					</span>
				</div>
			</header>
			<progress className="study-top-track" value={complete} max={total || 1} aria-label="Tiến độ ghi nhớ chủ đề" />
			{busy && (
				<div className="study-layout" role="status" aria-label="Đang tải bài học">
					<div className="study-content">
						<section className="study-panel">
							<span className="app-skeleton-line app-skeleton-title" />
							<span className="app-skeleton-line app-skeleton-mid" />
						</section>
						<section className="study-panel">
							<span className="app-skeleton-line app-skeleton-title" />
							<span className="app-skeleton-line app-skeleton-mid" />
						</section>
					</div>
					<aside className="study-panel study-sidebar" aria-hidden="true">
						<span className="app-skeleton-line app-skeleton-title" />
						<span className="app-skeleton-line app-skeleton-mid" />
					</aside>
				</div>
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
								wordLookup={wordLookup}
								initialSessionId={resumeSessionId}
								request={request}
								back={() => {
									clearPracticeSessionId(practiceSessionStorageKey(accountId, id, page));
									setResumeSessionId(undefined);
									setPractice(false);
									setSelected(words[words.length - 1].id);
									setFocusTick((tick) => tick + 1);
								}}
								skip={advanceAfterPractice}
								done={advanceAfterPractice}
								onUnavailable={handlePracticeUnavailable}
								onCompleted={handlePracticeCompleted}
							/>
						) : unresolvedWordMessage ? (
							<section className="study-panel study-finish" role="alert" data-testid="study-deeplink-unresolved">
								<AlertCircle size={40} aria-hidden="true" />
								<h1 ref={headingRef} tabIndex={-1}>
									Không mở được bài học được yêu cầu
								</h1>
								<p>{unresolvedWordMessage}</p>
								<div className="study-footer study-finish-actions">
									<AppLink href={`/app/tu-dien/chu-de/${id}`} className="study-button">
										Danh sách từ chủ đề
									</AppLink>
								</div>
							</section>
						) : (
							word && (
								lessonStep === "CAMERA" && hasCameraPath ? (
									<div className="study-camera-step" data-testid="study-camera-step">
											<div className="study-camera-step-nav">
												<button
													type="button"
													className="study-back-to-video"
													onClick={handleReviewSample}
													data-testid="study-back-to-video-btn"
												>
													<ArrowLeft size={16} aria-hidden="true" />
													Quay lại xem video
												</button>
											</div>

											<section className="study-lesson-bar">
												<h1 ref={headingRef} tabIndex={-1}>
													Bài {String(lessonPosition).padStart(2, "0")} – {word.word}
												</h1>
												<div className="study-lesson-badges">
													{phaseIndicator && (
														<span className={`study-phase-pill tone-${phaseIndicator.tone}`} data-testid="study-phase-badge">
															{phaseIndicator.label}
														</span>
													)}
												</div>
											</section>

											<CameraPracticePanel
												key={`${accountId ?? "anon"}:${id}:${word.id}`}
												topicId={id}
												entryId={word.id}
												wordLabel={word.word}
												wordStage={word.stage}
												cameraStatus={word.cameraStatus ?? "NONE"}
												signTemplate={word.signTemplate}
												cameraExempt={word.cameraExempt}
												sampleVideoUrl={word.videoPath}
												samplePosterUrl={word.posterPath}
												policy={cameraPolicy}
												request={request}
												onAttemptConfirmed={handleCameraAttemptConfirmed}
												onReviewSample={handleReviewSample}
												onPolicyStale={() => setPolicyRevision((value) => value + 1)}
											/>

											<section
												className="study-panel study-action-bar"
												aria-label="Điều hướng bài học"
												data-testid="study-action-bar"
											>
												<div className="study-action-row">
													<button
														className="study-button study-action-prev"
														type="button"
														onClick={handleReviewSample}
														data-testid="study-prev-lesson-btn"
													>
														<ArrowLeft size={17} aria-hidden="true" />
														<span className="study-action-prev-label">Xem lại video</span>
													</button>

													<div className="study-action-center">
														<span className="study-position-pill" data-testid="study-position-count">
															<span className="sr-only">Bài </span>
															{lessonPosition}/{lessonTotal}
														</span>
													</div>

													<button
														className="study-button primary study-action-next"
														type="button"
														disabled={!canAdvanceCurrent}
														aria-keyshortcuts="ArrowRight"
														title={
															!canAdvanceCurrent
																? `Đạt từ ${scoreThresholdPoints}% để mở bài tiếp theo`
																: "Tiếp tục (Phím mũi tên phải)"
														}
														onClick={() => void handleNextLesson()}
														data-testid="study-next-lesson-btn"
													>
														<span>{primaryButtonText}</span>
														<ArrowRight size={17} aria-hidden="true" />
													</button>
												</div>

												<p className="study-action-note" data-testid="study-next-lesson-note">
													{canAdvanceCurrent
														? "Đã đạt thực hành camera. Bấm để tiếp tục."
														: `Đạt từ ${scoreThresholdPoints}% để mở bài tiếp theo.`}
												</p>
											</section>
										</div>
									) : (
										<div className="study-watch-step" data-testid="study-watch-step">
											<section className="study-lesson-bar">
												<h1 ref={headingRef} tabIndex={-1}>
													Bài {String(lessonPosition).padStart(2, "0")} – {word.word}
												</h1>
												<div className="study-lesson-badges">
													{phaseIndicator && (
														<span className={`study-phase-pill tone-${phaseIndicator.tone}`} data-testid="study-phase-badge">
															{phaseIndicator.label}
														</span>
													)}
													{currentStageBadge && (
														<span className={`study-stage-badge tone-${currentStageBadge.tone}`}>
															{currentStageBadge.label}
														</span>
													)}
													{word.cameraStatus === "PASSED" && (
														<span className="study-stage-badge tone-camera-passed" data-testid="lesson-camera-passed-badge">
															Đã luyện camera
														</span>
													)}
												</div>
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

											<section
												className="study-panel study-action-bar"
												aria-label="Điều hướng bài học"
												data-testid="study-action-bar"
											>
												<div className="study-action-row">
													<button
														className="study-button study-action-prev"
														type="button"
														disabled={!canGoPrev}
														aria-keyshortcuts="ArrowLeft"
														title="Bài trước (Phím mũi tên trái)"
														onClick={handlePrevLesson}
														data-testid="study-prev-lesson-btn"
													>
														<ArrowLeft size={17} aria-hidden="true" />
														<span className="study-action-prev-label">Bài trước</span>
													</button>

													<div className="study-action-center">
														<span
															className="study-position-pill"
															data-testid="study-position-count"
														>
															<span className="sr-only">Bài </span>
															{lessonPosition}/{lessonTotal}
														</span>
														<kbd
															className="study-kbd-hint"
															title="Phím tắt: mũi tên trái/phải để chuyển bài"
														>
															← →
														</kbd>
													</div>

													<button
														className="study-button primary study-action-next"
														type="button"
														disabled={!canAdvanceCurrent}
														aria-keyshortcuts="ArrowRight"
														title={
															needsCameraStep
																? "Mở bước thực hành camera"
																: "Tiếp tục (Phím mũi tên phải)"
														}
														onClick={() => void handleNextLesson()}
														data-testid="study-next-lesson-btn"
													>
														{needsCameraStep && <Camera size={17} aria-hidden="true" />}
														<span>{needsCameraStep ? "Thực hành camera" : primaryButtonText}</span>
														<ArrowRight size={17} aria-hidden="true" />
													</button>
												</div>

												{!hasCameraPath ? (
													<p className="study-action-note study-camera-skip-note" data-testid="camera-skip-note">
														{word.cameraExempt
															? "Từ này không cần thực hành camera."
															: "Chưa có mẫu camera cho từ này — bạn có thể đi tiếp."}
													</p>
												) : (
													<p className="study-action-note" data-testid="study-next-lesson-note">
														{needsCameraStep
															? `Xem kỹ ký hiệu rồi thực hành camera (đạt từ ${scoreThresholdPoints}%).`
															: word.stage === "LEARNING"
																? hasPractice
																	? "Đã đạt thực hành camera. Hoàn thành luyện tập cuối trang để ghi nhớ."
																	: "Đã đạt thực hành camera và sẵn sàng chuyển bài."
																: "Đang xem lại ký hiệu đã học; không thay đổi tiến độ đã lưu."}
													</p>
												)}
											</section>

											<article className="study-panel study-details">
												<div className="study-details-body">
													{copy?.meaning && (
														<section className="study-section">
															<h2>
																<BookOpen size={16} aria-hidden="true" />
																Nghĩa
															</h2>
															<p className="study-text">{copy.meaning}</p>
															{!copy.example && isAiDraftContent(word.contentSource) && (
																<p
																	className="study-note study-ai-note"
																	role="note"
																	data-testid="study-ai-draft-notice"
																>
																	<Info size={13} aria-hidden="true" />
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
																	className="study-note study-ai-note"
																	role="note"
																	data-testid="study-ai-draft-notice"
																>
																	<Info size={13} aria-hidden="true" />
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
												</div>

												<div className="study-utility-row">
													{copy && copy.frames.length > 0 && (
														<button
															ref={stepsToggleRef}
															type="button"
															className={`study-disclosure-btn${stepsExpanded ? " is-open" : ""}`}
															aria-expanded={stepsExpanded}
															aria-controls="study-steps-strip"
															onClick={() => setStepsExpanded((open) => !open)}
															data-testid="study-steps-toggle"
														>
															<Eye size={15} aria-hidden="true" />
															<span>
																{stepsExpanded
																	? "Ẩn từng bước"
																	: `Xem từng bước (${copy.frames.length})`}
															</span>
															<ChevronDown
																size={15}
																aria-hidden="true"
																className={`study-disclosure-chevron${stepsExpanded ? " rotated" : ""}`}
															/>
														</button>
													)}

													<button
														type="button"
														className={`study-disclosure-btn study-tip-trigger${tipOpen ? " is-open" : ""}`}
														aria-expanded={tipOpen}
														aria-controls="study-tip-body"
														onClick={() => setTipOpen((open) => !open)}
														data-testid="study-tip-toggle"
													>
														<Lightbulb size={15} aria-hidden="true" />
														<span>Mẹo học</span>
														<ChevronDown
															size={15}
															aria-hidden="true"
															className={`study-disclosure-chevron${tipOpen ? " rotated" : ""}`}
														/>
													</button>

													{hasCameraPath && !needsCameraStep && (
														<button
															type="button"
															className="study-disclosure-btn"
															onClick={() => {
																setLessonStep("CAMERA");
																setFocusTick((tick) => tick + 1);
															}}
															data-testid="study-reopen-camera-btn"
														>
															<Camera size={15} aria-hidden="true" />
															<span>Luyện lại camera</span>
														</button>
													)}
												</div>

												{stepsExpanded && copy && copy.frames.length > 0 && (
													<section
														id="study-steps-strip"
														className="study-steps-panel"
														aria-label="Khung hình theo thứ tự"
														data-testid="study-steps-strip"
													>
														<div className="study-frames-header">
															<h2>Khung hình theo thứ tự</h2>
															{lightboxImages.length > 0 && (
																<button
																	ref={zoomButtonRef}
																	type="button"
																	className="study-zoom-btn"
																	onClick={() => setLightboxOpen(true)}
																	data-testid="study-zoom-btn"
																>
																	<Maximize2 size={14} aria-hidden="true" />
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

												{tipOpen && (
													<aside id="study-tip-body" className="study-tip" data-testid="study-tip-body">
														<Lightbulb size={18} aria-hidden="true" />
														<p>
															Chỉnh tốc độ chậm hơn trong trình phát video để quan sát hướng tay, rồi lặp lại theo từng khung hình.
														</p>
													</aside>
												)}

												{(copy?.source || word.stage === "REVIEW") && (
													<div className="study-meta-foot">
														{copy?.source && <p className="study-source">{copy.source}</p>}
														{word.stage === "REVIEW" && (
															<p className="study-review-note">
																Đang ở trạng thái Cần ôn · xem lại không đổi lịch ôn tập.
															</p>
														)}
													</div>
												)}
											</article>

											{lightboxImages.length > 0 && (
												<ImageLightbox
													open={lightboxOpen}
													images={lightboxImages}
													initialIndex={Math.min(activeFrame, lightboxImages.length - 1)}
													title={word.word}
													onIndexChange={setActiveFrame}
													onClose={() => setLightboxOpen(false)}
													returnFocusRef={stepsExpanded ? zoomButtonRef : stepsToggleRef}
												/>
											)}
										</div>
								)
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
							<h2>Danh sách bài học</h2>
							<div className="study-progress-label">
								<span>
									{complete} / {total} ký hiệu đã nhớ
								</span>
								<strong>{percent}%</strong>
							</div>
							<progress value={complete} max={total || 1} aria-label="Ký hiệu đã ghi nhớ" />
							<nav aria-label="Các bài trong chủ đề">
								{words.map((item, position) => {
									const unlocked = isLessonUnlockedForPolicy(words, position, seenIds, requiredForProgress, cameraPolicy);
									const seen = !requiredForProgress && item.stage === "LEARNING" && seenIds.has(item.id);
									const isActive = !practice && !finished && word?.id === item.id;
									return (
										<button
											type="button"
											key={item.id}
											disabled={!unlocked}
											title={
												!unlocked
													? requiredForProgress
														? "Hoàn thành thực hành camera các bài trước để mở bài này"
														: "Xem các bài trước để mở bài này"
													: undefined
											}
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
											) : item.cameraStatus === "PASSED" ? (
												<Camera className="study-camera-done" size={17} aria-hidden="true" />
											) : seen ? (
												<Eye className="study-seen" size={17} aria-hidden="true" />
											) : (
												<Play size={17} aria-hidden="true" />
											)}
											<span className="study-ordinal">{String(offset + position + 1).padStart(2, "0")}</span>
											<span className="study-lesson-word">{item.word}</span>
											{item.stage === "REVIEW" && <span className="study-lesson-tag review">Cần ôn</span>}
											{item.stage === "LEARNING" && item.cameraStatus === "PASSED" && (
												<span className="study-lesson-tag camera-done">Đã luyện</span>
											)}
										</button>
									);
								})}
								{hasPractice && (
									<button
										type="button"
										disabled={!pageReadyForPractice}
										title={
											!pageReadyForPractice
												? requiredForProgress
													? "Hoàn thành thực hành camera cho mọi bài trên trang để mở luyện tập"
													: "Xem hết các bài trên trang để mở luyện tập"
												: undefined
										}
										className={`study-lesson study-practice-link ${practice ? "active" : ""}`}
										aria-current={practice ? "step" : undefined}
										onClick={() => {
											if (pageReadyForPractice) openPractice();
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
								nextDisabled={!pageReadyForPractice}
								change={(next) => {
									if (next > page && !pageReadyForPractice) return;
									initialWordPending.current = undefined;
									initialStepPending.current = undefined;
									setUnresolvedWordMessage("");
									clearPracticeSessionId(practiceSessionStorageKey(accountId, id, page));
									setResumeSessionId(undefined);
									setData(undefined);
									setPage(next);
									setMobileMenuOpen(false);
								}}
							/>
							<p className="study-note">
								Trang {page}/{data.pages} · {total} ký hiệu
								<br />
								{requiredForProgress
									? `Hoàn thành thực hành camera (đạt từ ${scoreThresholdPoints}%) để mở bài kế. Hoàn thành luyện tập để ghi nhớ ký hiệu.`
									: "Xem bài trước để mở bài kế. Hoàn thành luyện tập để ghi nhớ ký hiệu."}
							</p>
						</div>
					</aside>
				</div>
			)}
		</div>
	);
}

type PracticeView = "loading" | "unavailable" | "fatal_error" | "quiz" | "exhausted_finish" | "sentences" | "results";

const MAX_STAGE2_SENTENCES = 5;
const SENTENCE_OPTION_KEYS = ["A", "B", "C", "D"] as const;

type CompleteState =
	| { status: "idle" }
	| { status: "saving"; skipRemaining: boolean }
	| { status: "saved"; result: PracticeCompletionResult }
	| { status: "error"; error: PracticeErrorInfo; skipRemaining: boolean };

function VideoPractice({
	topicId,
	accountId,
	page,
	pages,
	wordLookup,
	initialSessionId,
	request,
	back,
	skip,
	done,
	onUnavailable,
	onCompleted,
}: {
	topicId: string;
	accountId: string | null;
	page: number;
	pages: number;
	wordLookup: ReadonlyMap<string, StudyWord>;
	initialSessionId?: string;
	request: RequestFn;
	back: () => void;
	skip: () => void;
	done: () => void;
	onUnavailable: () => void;
	onCompleted: (result: PracticeCompletionResult) => void;
}) {
	const sessionKey = practiceSessionStorageKey(accountId, topicId, page);
	const [view, setView] = useState<PracticeView>("loading");
	const [session, setSession] = useState<PracticeSession | null>(null);
	const [queue, setQueue] = useState<string[]>([]);
	const skippedCameras = useRef({ sessionId: "", ids: new Set<string>() });
	const [selectedOptionId, setSelectedOptionId] = useState("");
	const [verdict, setVerdict] = useState<PracticeAnswerVerdict | null>(null);
	const [submittingAnswer, setSubmittingAnswer] = useState(false);
	const [pendingAnswer, setPendingAnswer] = useState<PracticeAnswerPayload | null>(null);
	const [answerError, setAnswerError] = useState<PracticeErrorInfo | null>(null);
	const [syncNotice, setSyncNotice] = useState("");
	const [fatalError, setFatalError] = useState<PracticeErrorInfo | null>(null);
	const [completeState, setCompleteState] = useState<CompleteState>({ status: "idle" });
	const [cooldownSeconds, setCooldownSeconds] = useState(0);
	const [focusTick, setFocusTick] = useState(0);
	const [sentenceUnits, setSentenceUnits] = useState<SentenceUnitItem[]>([]);
	const [sentenceTotalAvailable, setSentenceTotalAvailable] = useState(0);
	const [sentenceIndex, setSentenceIndex] = useState(0);
	const [sentenceExercise, setSentenceExercise] = useState<SentenceExerciseData | null>(null);
	const [sentenceLoading, setSentenceLoading] = useState(false);
	const [sentenceChoiceId, setSentenceChoiceId] = useState("");
	const [sentenceSubmitting, setSentenceSubmitting] = useState(false);
	const [pendingSentenceAnswer, setPendingSentenceAnswer] = useState<{
		unitId: string;
		exerciseId: string;
		choiceId: string;
	} | null>(null);
	const [sentenceVerdict, setSentenceVerdict] = useState<SentenceAnswerVerdict | null>(null);
	const [sentenceError, setSentenceError] = useState<SentenceErrorInfo | null>(null);
	const [sentenceResults, setSentenceResults] = useState<Readonly<Record<string, boolean>>>({});
	const sentenceResultValues = Object.values(sentenceResults);
	const sentenceTally = {
		answered: sentenceResultValues.length,
		correct: sentenceResultValues.filter(Boolean).length,
	};

	const headingRef = useRef<HTMLHeadingElement>(null);
	const feedbackRef = useRef<HTMLParagraphElement>(null);
	const errorRef = useRef<HTMLDivElement>(null);
	const loadAbortRef = useRef<AbortController | null>(null);
	const answerAbortRef = useRef<AbortController | null>(null);
	const completeAbortRef = useRef<AbortController | null>(null);
	const sentenceAbortRef = useRef<AbortController | null>(null);
	const cooldownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const lastLoadModeRef = useRef<{ kind: "resume"; sessionId: string } | { kind: "start"; seedSalt?: string }>(
		initialSessionId ? { kind: "resume", sessionId: initialSessionId } : { kind: "start" },
	);

	const onUnavailableRef = useRef(onUnavailable);
	onUnavailableRef.current = onUnavailable;
	const onCompletedRef = useRef(onCompleted);
	onCompletedRef.current = onCompleted;

	const startCooldown = useCallback((durationMs = RATE_LIMIT_COOLDOWN_MS) => {
		if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
		const endAt = Date.now() + durationMs;
		setCooldownSeconds(Math.max(1, Math.ceil(durationMs / 1000)));
		cooldownTimerRef.current = setInterval(() => {
			const left = Math.ceil((endAt - Date.now()) / 1000);
			if (left <= 0) {
				if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
				cooldownTimerRef.current = null;
				setCooldownSeconds(0);
			} else {
				setCooldownSeconds(left);
			}
		}, 250);
	}, []);

	useEffect(() => {
		return () => {
			loadAbortRef.current?.abort();
			answerAbortRef.current?.abort();
			completeAbortRef.current?.abort();
			sentenceAbortRef.current?.abort();
			if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
		};
	}, []);

	const loadSentenceExercise = useCallback(
		async (units: readonly SentenceUnitItem[], idx: number) => {
			const unit = units[idx];
			if (!unit) {
				setView("results");
				setFocusTick((tick) => tick + 1);
				return;
			}
			sentenceAbortRef.current?.abort();
			const controller = new AbortController();
			sentenceAbortRef.current = controller;
			setSentenceLoading(true);
			setSentenceExercise(null);
			setSentenceChoiceId("");
			setPendingSentenceAnswer(null);
			setSentenceVerdict(null);
			setSentenceError(null);
			try {
				const exercise = await startSentenceExercise(
					request,
					unit.id,
					"WATCH_AND_PICK_MEANING",
					controller.signal,
				);
				if (controller.signal.aborted) return;
				setSentenceExercise(exercise);
			} catch (err) {
				if (controller.signal.aborted) return;
				const info = classifySentenceError(err);
				if (!info.retryable) {
					if (idx + 1 < units.length) {
						setSentenceIndex(idx + 1);
						void loadSentenceExercise(units, idx + 1);
					} else {
						setView("results");
						setFocusTick((tick) => tick + 1);
					}
					return;
				}
				setSentenceError(info);
			} finally {
				if (sentenceAbortRef.current === controller) {
					sentenceAbortRef.current = null;
					setSentenceLoading(false);
				}
			}
		},
		[request],
	);

	const runComplete = useCallback(
		async (sessionId: string, skipRemaining: boolean) => {
			completeAbortRef.current?.abort();
			const controller = new AbortController();
			completeAbortRef.current = controller;
			setView("results");
			setCompleteState({ status: "saving", skipRemaining });
			setFocusTick((tick) => tick + 1);
			try {
				const result = await completePracticeSession(request, sessionId, { skipRemaining }, controller.signal);
				if (controller.signal.aborted) return;
				clearPracticeSessionId(sessionKey);
				setCompleteState({ status: "saved", result });
				onCompletedRef.current(result);

				let picked: SentenceUnitItem[] = [];
				let totalUnlocked = 0;
				try {
					const sentenceData = await fetchTopicSentences(request, topicId, controller.signal);
					if (controller.signal.aborted) return;
					picked = pickPracticeSentenceUnits(sentenceData.units, MAX_STAGE2_SENTENCES);
					totalUnlocked = sentenceData.summary.unlocked;
				} catch {
					// Silently skip Stage 2 when no sentence units exist or endpoint is unavailable.
				}
				if (controller.signal.aborted) return;
				if (picked.length > 0) {
					setSentenceUnits(picked);
					setSentenceTotalAvailable(totalUnlocked);
					setSentenceIndex(0);
					setPendingSentenceAnswer(null);
					setSentenceResults({});
					setView("sentences");
					setFocusTick((tick) => tick + 1);
					void loadSentenceExercise(picked, 0);
				}
			} catch (err) {
				if (controller.signal.aborted) return;
				const info = classifyPracticeError(err);
				if (info.kind === "expired" || info.kind === "not_found") {
					clearPracticeSessionId(sessionKey);
				}
				if (info.kind === "rate_limited") startCooldown();
				setCompleteState({ status: "error", error: info, skipRemaining });
			} finally {
				if (completeAbortRef.current === controller) completeAbortRef.current = null;
			}
		},
		[loadSentenceExercise, request, sessionKey, startCooldown, topicId],
	);

	const applyLoadedSession = useCallback(
		(loaded: PracticeSession, priorOrder?: readonly string[]) => {
			if (skippedCameras.current.sessionId !== loaded.sessionId) {
				skippedCameras.current = { sessionId: loaded.sessionId, ids: new Set<string>() };
			}
			setSession(loaded);
			setSelectedOptionId("");
			setVerdict(null);
			setPendingAnswer(null);
			setAnswerError(null);
			setFatalError(null);

			if (loaded.status === "COMPLETED") {
				void runComplete(loaded.sessionId, false);
				return;
			}

			writePracticeSessionId(sessionKey, {
				accountId,
				topicId,
				page,
				sessionId: loaded.sessionId,
			});

			// Optional skips are local intent; GET still reports these items unsolved.
			const nextQueue = buildPracticeQueue(loaded.questions, priorOrder).filter(
				id => !skippedCameras.current.ids.has(id),
			);
			setQueue(nextQueue);
			if (nextQueue.length === 0) {
				if (loaded.remaining === 0) {
					void runComplete(loaded.sessionId, false);
				} else {
					setView("exhausted_finish");
					setFocusTick((tick) => tick + 1);
				}
				return;
			}

			setView("quiz");
			setFocusTick((tick) => tick + 1);
		},
		[accountId, page, runComplete, sessionKey, topicId],
	);

	const loadSession = useCallback(
		async (mode: { kind: "resume"; sessionId: string } | { kind: "start"; seedSalt?: string }, priorOrder?: readonly string[]) => {
			lastLoadModeRef.current = mode;
			loadAbortRef.current?.abort();
			const controller = new AbortController();
			loadAbortRef.current = controller;
			setView("loading");
			setFatalError(null);
			setSyncNotice("");
			setCompleteState({ status: "idle" });
			setPendingSentenceAnswer(null);
			setSentenceResults({});
			try {
				const loaded =
					mode.kind === "resume"
						? await getPracticeSession(request, mode.sessionId, controller.signal)
						: await startPracticeSession(
								request,
								topicId,
								{ page, review: true, ...(mode.seedSalt ? { seedSalt: mode.seedSalt } : {}) },
								controller.signal,
							);
				if (controller.signal.aborted) return;
				applyLoadedSession(loaded, priorOrder);
			} catch (err) {
				if (controller.signal.aborted) return;
				const info = classifyPracticeError(err);
				if (info.kind === "unavailable") {
					clearPracticeSessionId(sessionKey);
					onUnavailableRef.current();
					setView("unavailable");
					setFocusTick((tick) => tick + 1);
					return;
				}
				if (info.kind === "expired" || info.kind === "completed" || info.kind === "not_found") {
					clearPracticeSessionId(sessionKey);
				}
				if (info.kind === "rate_limited") startCooldown();
				setFatalError(info);
				setView("fatal_error");
				setFocusTick((tick) => tick + 1);
			} finally {
				if (loadAbortRef.current === controller) loadAbortRef.current = null;
			}
		},
		[applyLoadedSession, page, request, sessionKey, startCooldown, topicId],
	);

	useEffect(() => {
		if (initialSessionId) {
			void loadSession({ kind: "resume", sessionId: initialSessionId });
		} else {
			void loadSession({ kind: "start" });
		}
	}, [initialSessionId, loadSession]);

	useEffect(() => {
		if (view === "quiz" && verdict) {
			feedbackRef.current?.focus();
			return;
		}
		if (view === "quiz" && answerError) {
			errorRef.current?.focus();
			return;
		}
		if (focusTick > 0) {
			headingRef.current?.focus();
		}
	}, [answerError, focusTick, verdict, view]);

	const resyncCurrentSession = useCallback(
		async (sessionId: string, currentOrder: readonly string[]) => {
			loadAbortRef.current?.abort();
			const controller = new AbortController();
			loadAbortRef.current = controller;
			try {
				const fresh = await getPracticeSession(request, sessionId, controller.signal);
				if (controller.signal.aborted) return;
				setSyncNotice("Trạng thái câu hỏi đã được đồng bộ lại từ máy chủ.");
				applyLoadedSession(fresh, currentOrder);
			} catch (err) {
				if (controller.signal.aborted) return;
				const info = classifyPracticeError(err);
				if (info.kind === "expired" || info.kind === "completed" || info.kind === "not_found") {
					clearPracticeSessionId(sessionKey);
					setFatalError(info);
					setView("fatal_error");
					setFocusTick((tick) => tick + 1);
					return;
				}
				if (info.kind === "rate_limited") startCooldown();
				setAnswerError(info);
			} finally {
				if (loadAbortRef.current === controller) loadAbortRef.current = null;
			}
		},
		[applyLoadedSession, request, sessionKey, startCooldown],
	);

	function startFreshSession() {
		clearPracticeSessionId(sessionKey);
		void loadSession({ kind: "start", seedSalt: makeSeedSalt() });
	}

	const currentQuestionId = queue[0];
	const question = session?.questions.find((item) => item.questionId === currentQuestionId);

	async function sendAnswer(payload: PracticeAnswerPayload) {
		if (!session || submittingAnswer) return;
		answerAbortRef.current?.abort();
		const controller = new AbortController();
		answerAbortRef.current = controller;
		setSubmittingAnswer(true);
		setAnswerError(null);
		setSyncNotice("");
		setPendingAnswer(payload);
		try {
			const nextVerdict = await submitPracticeAnswer(request, session.sessionId, payload, controller.signal);
			if (controller.signal.aborted) return;
			// GET supplies camera content only after the server has locked all same-target quiz first attempts.
      const fresh = await getPracticeSession(request, session.sessionId, controller.signal);
      if (controller.signal.aborted) return;
      setSession(fresh);
      const previouslyLocked = new Set(session.questions.filter(item => item.direction === "CAMERA" && item.locked).map(item => item.questionId));
      const unlocked = fresh.questions.filter(item => item.direction === "CAMERA" && !item.locked && !item.solved && previouslyLocked.has(item.questionId));
      // Keep deliberate skips and retry order; only append camera items newly unlocked by this answer.
      setQueue(prior => [...prior, ...unlocked.map(item => item.questionId).filter(id => !prior.includes(id))]);
			setVerdict(nextVerdict);
			setPendingAnswer(null);
		} catch (err) {
			if (controller.signal.aborted) return;
			const info = classifyPracticeError(err);
			if (info.kind === "expired" || info.kind === "completed" || info.kind === "not_found") {
				clearPracticeSessionId(sessionKey);
				setPendingAnswer(null);
				setFatalError(info);
				setView("fatal_error");
				setFocusTick((tick) => tick + 1);
				return;
			}
			if (info.kind === "conflict") {
				setPendingAnswer(null);
				void resyncCurrentSession(session.sessionId, queue);
				return;
			}
			if (info.kind === "rate_limited") startCooldown();
			// Keep pendingAnswer and selectedOptionId intact so retry replays exact (questionId, optionId, attempt).
			setAnswerError(info);
		} finally {
			if (answerAbortRef.current === controller) answerAbortRef.current = null;
			if (!controller.signal.aborted) setSubmittingAnswer(false);
		}
	}

	if (view === "loading") {
		return (
			<section className="study-panel" role="status" data-testid="practice-loading">
				<h1 ref={headingRef} tabIndex={-1}>
					Đang chuẩn bị bài luyện tập…
				</h1>
				<span className="app-skeleton-line app-skeleton-title" />
				<span className="app-skeleton-line app-skeleton-mid" />
			</section>
		);
	}

	if (view === "unavailable") {
		return (
			<section className="study-panel" data-testid="practice-unavailable">
				<h1 ref={headingRef} tabIndex={-1}>
					Chưa đủ nội dung để luyện tập
				</h1>
				<p>Cần ít nhất 4 video và nghĩa khác nhau khả dụng trong chủ đề để tạo câu hỏi 4 lựa chọn cho trang này.</p>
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

	if (view === "fatal_error" && fatalError) {
		const needsFresh =
			fatalError.kind === "expired" || fatalError.kind === "completed" || fatalError.kind === "not_found";
		return (
			<section className="study-panel study-session-notice" data-testid="practice-session-error">
				<div className="study-save-error" role="alert">
					<AlertCircle size={20} aria-hidden="true" />
					<div>
						<h1 ref={headingRef} tabIndex={-1} className="study-error-heading">
							{fatalError.kind === "expired"
								? "Phiên luyện tập đã hết hạn"
								: fatalError.kind === "completed"
									? "Phiên luyện tập đã hoàn tất"
									: fatalError.kind === "guest_expired"
										? "Phiên dùng thử đã hết hạn"
										: "Không thể mở phiên luyện tập"}
						</h1>
						<p>{fatalError.message}</p>
						{cooldownSeconds > 0 && (
							<p className="study-note" role="status">
								Vui lòng chờ {cooldownSeconds} giây rồi thử lại.
							</p>
						)}
					</div>
				</div>
				<div className="study-footer">
					<button type="button" className="study-button" onClick={back}>
						<ArrowLeft size={18} aria-hidden="true" />
						Về bài học
					</button>
					<div className="study-footer-group">
						{needsFresh && (
							<button type="button" className="study-button primary" onClick={startFreshSession}>
								<RefreshCw size={16} aria-hidden="true" />
								Tạo phiên mới
							</button>
						)}
						{fatalError.retryable && (
							<button
								type="button"
								className="study-button primary"
								disabled={cooldownSeconds > 0}
								onClick={() => void loadSession(lastLoadModeRef.current)}
							>
								<RefreshCw size={16} aria-hidden="true" />
								{cooldownSeconds > 0 ? `Thử lại (${cooldownSeconds}s)` : "Thử lại"}
							</button>
						)}
					</div>
				</div>
			</section>
		);
	}

	if (view === "exhausted_finish" && session) {
		return (
			<section className="study-panel study-finish" data-testid="practice-exhausted-finish">
				<AlertCircle size={44} aria-hidden="true" />
				<h1 ref={headingRef} tabIndex={-1}>
					Kết thúc lượt luyện tập
				</h1>
				<p role="status">
					Bạn đã đi hết lượt luyện tập. Còn <strong>{session.remaining}</strong> câu hết lượt thử hoặc chưa giải đúng.
					Hãy chọn lưu kết quả hiện tại để tổng kết các từ đã đạt, hoặc tạo phiên mới để luyện lại.
				</p>
				<div className="study-footer study-finish-actions">
					<button type="button" className="study-button" onClick={back}>
						<ArrowLeft size={18} aria-hidden="true" />
						Về bài học
					</button>
					<button
						type="button"
						className="study-button primary"
						onClick={() => void runComplete(session.sessionId, true)}
					>
						Lưu kết quả & xem tổng kết
						<ArrowRight size={18} aria-hidden="true" />
					</button>
				</div>
			</section>
		);
	}

	async function handleSubmitSentenceAnswer() {
		if (sentenceSubmitting || sentenceVerdict) return;
		const payload =
			pendingSentenceAnswer ??
			(sentenceUnits[sentenceIndex] && sentenceExercise && sentenceChoiceId
				? {
						unitId: sentenceUnits[sentenceIndex].id,
						exerciseId: sentenceExercise.exerciseId,
						choiceId: sentenceChoiceId,
					}
				: null);
		if (!payload) return;
		sentenceAbortRef.current?.abort();
		const controller = new AbortController();
		sentenceAbortRef.current = controller;
		setPendingSentenceAnswer(payload);
		setSentenceSubmitting(true);
		setSentenceError(null);
		try {
			const res = await submitSentenceAnswer(
				request,
				payload.unitId,
				{ exerciseId: payload.exerciseId, choiceId: payload.choiceId },
				controller.signal,
			);
			if (controller.signal.aborted) return;
			setPendingSentenceAnswer(null);
			setSentenceVerdict(res);
			setSentenceResults((prev) =>
				Object.hasOwn(prev, payload.exerciseId) ? prev : { ...prev, [payload.exerciseId]: res.correct },
			);
		} catch (err) {
			if (controller.signal.aborted) return;
			const info = classifySentenceError(err);
			if (!info.retryable || info.restartExercise) {
				setPendingSentenceAnswer(null);
			}
			setSentenceError(info);
		} finally {
			if (sentenceAbortRef.current === controller) {
				sentenceAbortRef.current = null;
				setSentenceSubmitting(false);
			}
		}
	}

	function handleNextSentence() {
		if (sentenceIndex + 1 < sentenceUnits.length) {
			const nextIdx = sentenceIndex + 1;
			setSentenceIndex(nextIdx);
			void loadSentenceExercise(sentenceUnits, nextIdx);
			setFocusTick((tick) => tick + 1);
		} else {
			setView("results");
			setFocusTick((tick) => tick + 1);
		}
	}

	if (view === "sentences") {
		const activeUnit = sentenceUnits[sentenceIndex];
		const hasMoreSentences = sentenceIndex + 1 < sentenceUnits.length;
		return (
			<>
				<section className="study-panel" data-testid="practice-sentence-stage">
					<div className="study-practice-heading">
						<div className="study-practice-tags">
							<span className="study-pill">
								<BookOpen size={15} aria-hidden="true" />
								Phần 2/2 · Ký hiệu trong câu
							</span>
						</div>
						<span>
							Câu {sentenceIndex + 1} / {sentenceUnits.length}
						</span>
					</div>

					<div className="study-prompt study-prompt-video-mode">
						<p>Xem video người ký thật và chọn nghĩa đúng của câu:</p>
						<h1 ref={headingRef} tabIndex={-1}>
							{activeUnit?.title ?? "Ký hiệu trong câu"}
						</h1>
						{sentenceLoading && (
							<p role="status" className="study-note">
								Đang tải video câu hỏi…
							</p>
						)}
						{sentenceExercise && (
							<div className="study-prompt-video">
								<SignVideo
									key={`sent-${sentenceExercise.exerciseId}`}
									src={sentenceExercise.videoUrl}
									label={`Video ${activeUnit?.title ?? "ký hiệu trong câu"}`}
								/>
							</div>
						)}
					</div>

					{sentenceVerdict && (
						<p
							ref={feedbackRef}
							tabIndex={-1}
							className={`study-feedback ${sentenceVerdict.correct ? "correct" : ""}`}
							role="status"
							data-testid="practice-sentence-feedback"
						>
							{sentenceVerdict.correct ? "Chính xác!" : "Chưa đúng."}
							{sentenceVerdict.vietnameseMeaning ? ` Nghĩa: “${sentenceVerdict.vietnameseMeaning}”.` : ""}
						</p>
					)}

					{sentenceError && (
						<div ref={errorRef} tabIndex={-1} className="study-inline-alert" role="alert">
							<AlertCircle size={20} aria-hidden="true" />
							<div>
								<p>{sentenceError.message}</p>
								{pendingSentenceAnswer && sentenceError.retryable ? (
									<button
										type="button"
										className="study-button primary"
										disabled={sentenceSubmitting}
										onClick={() => void handleSubmitSentenceAnswer()}
										data-testid="practice-sentence-retry-btn"
									>
										<RefreshCw size={16} aria-hidden="true" />
										Thử lại
									</button>
								) : (
									(sentenceError.retryable || sentenceError.restartExercise) && (
										<button
											type="button"
											className="study-button primary"
											disabled={sentenceLoading}
											onClick={() => void loadSentenceExercise(sentenceUnits, sentenceIndex)}
											data-testid="practice-sentence-retry-btn"
										>
											<RefreshCw size={16} aria-hidden="true" />
											Thử lại
										</button>
									)
								)}
							</div>
						</div>
					)}
				</section>

				{sentenceExercise && (
					<section className="study-panel">
						<div className="study-practice-heading">
							<h2>Chọn nghĩa tương ứng với video</h2>
							<span>{sentenceExercise.options.length} lựa chọn</span>
						</div>

						<div className="study-text-choices" data-testid="practice-sentence-choices">
							{sentenceExercise.options.map((opt, pos) => {
								const letter = SENTENCE_OPTION_KEYS[pos] ?? String(pos + 1);
								const isSelected = opt.id === (pendingSentenceAnswer?.choiceId ?? sentenceChoiceId);
								const isCorrectChoice = Boolean(sentenceVerdict?.correct && isSelected);
								const isWrongChoice = Boolean(sentenceVerdict && !sentenceVerdict.correct && isSelected);
								const tone = isCorrectChoice ? " is-correct" : isWrongChoice ? " is-wrong" : "";
								return (
									<button
										key={opt.id}
										type="button"
										disabled={Boolean(sentenceVerdict) || sentenceSubmitting || Boolean(pendingSentenceAnswer)}
										aria-pressed={isSelected}
										className={`study-text-choice${isSelected ? " active" : ""}${tone}`}
										data-testid={`practice-sentence-option-${pos}`}
										onClick={() => setSentenceChoiceId(opt.id)}
									>
										<span className="study-choice-letter" aria-hidden="true">
											{letter}
										</span>
										<span className="study-choice-copy">
											<strong>{opt.text}</strong>
										</span>
									</button>
								);
							})}
						</div>

						<footer className="study-footer">
							<div className="study-footer-group">
								<button
									type="button"
									className="study-button study-button-subtle"
									onClick={() => {
										setView("results");
										setFocusTick((tick) => tick + 1);
									}}
								>
									Bỏ qua phần câu
								</button>
								<AppLink href={topicSentencesHref(topicId)} className="study-button study-button-subtle">
									Mở danh sách câu
								</AppLink>
							</div>
							<div className="study-footer-group">
								{!sentenceVerdict ? (
									<button
										type="button"
										className="study-button primary"
										disabled={(!sentenceChoiceId && !pendingSentenceAnswer) || sentenceSubmitting}
										onClick={() => void handleSubmitSentenceAnswer()}
										data-testid="practice-sentence-submit-btn"
									>
										{sentenceSubmitting ? "Đang kiểm tra…" : "Kiểm tra đáp án"}
										<Check size={18} aria-hidden="true" />
									</button>
								) : (
									<button
										type="button"
										className="study-button primary"
										onClick={handleNextSentence}
										data-testid="practice-sentence-next-btn"
									>
										{hasMoreSentences ? "Câu tiếp theo" : "Xem tổng kết"}
										<ArrowRight size={18} aria-hidden="true" />
									</button>
								)}
							</div>
						</footer>
					</section>
				)}
			</>
		);
	}

	if (view === "results") {
		const saved = completeState.status === "saved" ? completeState.result : undefined;
		const labelFor = (entryId: string) => wordLookup.get(entryId)?.word;

		const partitionLabels = (rows: PracticeCompletionResult["updated"]) => {
			const named: string[] = [];
			let extraOffPage = 0;
			for (const row of rows) {
				const name = labelFor(row.entryId);
				if (name) named.push(name);
				else extraOffPage += 1;
			}
			return { named, extraOffPage, total: rows.length };
		};

		const promoted = saved ? partitionLabels(saved.updated.filter((row) => row.promoted)) : undefined;
		const needsPractice = saved ? partitionLabels(saved.updated.filter((row) => row.stage === "LEARNING")) : undefined;
		const due = saved ? partitionLabels(saved.updated.filter((row) => row.stage === "REVIEW")) : undefined;

		return (
			<section className="study-panel study-finish" data-testid="practice-results">
				<CheckCircle2 size={44} aria-hidden="true" />
				<h1 ref={headingRef} tabIndex={-1}>
					Hoàn thành luyện tập
				</h1>

				{saved ? (
					<p role="status">
						{session?.cameraRequired ? "Số từ đạt điều kiện trong phiên" : "Bạn trả lời đúng ngay lần đầu"}{" "}
						<strong>
							{saved.summary.score}/{saved.summary.total}
						</strong>{" "}
						từ. {session?.cameraRequired
                ? "Một từ đạt điều kiện khi mọi quiz đúng lần đầu và camera bắt buộc đã đạt hoặc được miễn."
                : "Một từ đạt ngưỡng ghi nhớ khi bạn trả lời đúng ngay lần đầu ở mọi câu về từ đó."}
					</p>
				) : (
					<p role="status">
						{completeState.status === "saving"
							? "Đang hoàn tất phiên và ghi nhận kết quả luyện tập từ máy chủ…"
							: "Chưa nhận được tổng kết từ máy chủ. Bạn có thể thử gửi hoàn tất lại mà không bị ghi trùng."}
					</p>
				)}

				{completeState.status === "saving" && (
					<p className="study-save-status" role="status">
						Đang lưu kết quả luyện tập…
					</p>
				)}

				{completeState.status === "error" && (
					<div className="study-save-error" role="alert">
						<AlertCircle size={20} aria-hidden="true" />
						<div>
							<p>
								{completeState.error.code === "CAMERA_REQUIRED"
									? "Cần hoàn thành thực hành camera cho các từ đang học trước khi hoàn tất luyện tập."
									: completeState.error.message}
							</p>
							{cooldownSeconds > 0 && (
								<p className="study-note" role="status">
									Vui lòng chờ {cooldownSeconds} giây rồi thử lại.
								</p>
							)}
							{completeState.error.code === "CAMERA_REQUIRED" ? (
								<button type="button" className="study-button primary" onClick={back}>
									<ArrowLeft size={16} aria-hidden="true" />
									Quay lại bài học
								</button>
							) : completeState.error.kind === "expired" || completeState.error.kind === "not_found" ? (
								<button type="button" className="study-button primary" onClick={startFreshSession}>
									<RefreshCw size={16} aria-hidden="true" />
									Tạo phiên mới
								</button>
							) : (
								session &&
								completeState.error.retryable && (
									<button
										type="button"
										className="study-button primary"
										disabled={cooldownSeconds > 0}
										onClick={() => void runComplete(session.sessionId, completeState.skipRemaining)}
									>
										<RefreshCw size={16} aria-hidden="true" />
										{cooldownSeconds > 0 ? `Thử lại (${cooldownSeconds}s)` : "Thử lưu lại"}
									</button>
								)
							)}
						</div>
					</div>
				)}

				{saved && (
					<div className="study-result-groups">
						{promoted && promoted.total > 0 && (
							<div className="study-result-group promoted" data-testid="practice-promoted">
								<h2>Vừa được ghi nhớ ({promoted.total} từ)</h2>
								<ul>
									{promoted.named.map((name) => (
										<li key={name}>{name}</li>
									))}
									{promoted.extraOffPage > 0 && <li>+{promoted.extraOffPage} từ ôn từ trang trước</li>}
								</ul>
							</div>
						)}
						{needsPractice && needsPractice.total > 0 && (
							<div className="study-result-group review" data-testid="practice-needs-review">
								<h2>Chưa đạt – luyện thêm ({needsPractice.total} từ)</h2>
								<ul>
									{needsPractice.named.map((name) => (
										<li key={name}>{name}</li>
									))}
									{needsPractice.extraOffPage > 0 && <li>+{needsPractice.extraOffPage} từ ôn từ trang trước</li>}
								</ul>
							</div>
						)}
						{due && due.total > 0 && (
							<div className="study-result-group review">
								<h2>Cần ôn ({due.total} từ)</h2>
								<ul>
									{due.named.map((name) => (
										<li key={name}>{name}</li>
									))}
									{due.extraOffPage > 0 && <li>+{due.extraOffPage} từ ôn từ trang trước</li>}
								</ul>
							</div>
						)}
						{promoted?.total === 0 && needsPractice?.total === 0 && due?.total === 0 && (
							<p className="study-note">Tất cả các từ trong lượt này đã ở trạng thái Đã nhớ.</p>
						)}
						{sentenceTally.answered > 0 && (
							<div className="study-result-group promoted" data-testid="practice-sentence-summary">
								<h2>Ký hiệu trong câu</h2>
								<p>
									Đúng <strong>{sentenceTally.correct}/{sentenceTally.answered}</strong> câu trong phiên luyện tập.
								</p>
							</div>
						)}
					</div>
				)}

				<div className="study-footer">
					<div className="study-footer-group">
						<button
							type="button"
							className="study-button"
							disabled={completeState.status !== "saved"}
							onClick={startFreshSession}
						>
							<RotateCcw size={18} aria-hidden="true" />
							Làm lại
						</button>
						{sentenceTotalAvailable > 0 && (
							<AppLink href={topicSentencesHref(topicId)} className="study-button study-button-subtle">
								Luyện thêm câu
							</AppLink>
						)}
					</div>
					<button
						type="button"
						className="study-button primary"
						disabled={completeState.status === "saving"}
						onClick={done}
					>
						{page < pages ? "Tiếp tục học" : "Hoàn thành chủ đề"}
						<ArrowRight size={18} aria-hidden="true" />
					</button>
				</div>
			</section>
		);
	}

	if (!session || !question) {
		return null;
	}

  if (question.direction === "CAMERA" && question.locked) return <p role="status">Hãy trả lời quiz để mở nội dung camera.</p>;
  if (question.direction === "CAMERA") return (
    <SessionCameraPractice key={question.questionId} question={question} topicId={topicId}
      sessionId={session.sessionId} request={request}
      onBack={back} onResync={() => void resyncCurrentSession(session.sessionId, queue)}
      onLoaded={(fresh) => applyLoadedSession(fresh, queue)}
      onSkip={() => {
        skippedCameras.current.ids.add(question.questionId);
        const next = queue.slice(1); setQueue(next);
        if (!next.length) {
          if (session.remaining === 0) void runComplete(session.sessionId, false);
          else { setView("exhausted_finish"); setFocusTick(tick => tick + 1); }
        }
      }} />
  );

	const totalQuestions = session.questions.length;
	const doneCount = totalQuestions - queue.length - session.questions.filter(item => item.direction === "CAMERA" && item.locked).length;
	const hasMoreInQueue = queue.length > 1;
	const isWordToVideo = question.direction === "WORD_TO_VIDEO";
	const isRetryQuestion = question.attempts > 0;
	const lockedSelection = Boolean(verdict) || submittingAnswer || Boolean(pendingAnswer);
	const revealedCorrectId = verdict?.correctOptionId ?? question.correctOptionId;
	const isExhaustedVerdict = Boolean(verdict && !verdict.correct && !verdict.requeue);

	const selectedVideoIndex =
		question.direction === "WORD_TO_VIDEO"
			? question.options.findIndex((option) => option.optionId === selectedOptionId)
			: -1;
	const selectedVideoOption =
		question.direction === "WORD_TO_VIDEO" && selectedVideoIndex >= 0
			? question.options[selectedVideoIndex]
			: undefined;

	function selectOption(optionId: string) {
		if (lockedSelection || !question) return;
		if (question.options.some((option) => option.optionId === optionId)) {
			setSelectedOptionId(optionId);
		}
	}

	function handleCheckAnswer() {
		if (!selectedOptionId || lockedSelection || !question) return;
		const payload: PracticeAnswerPayload = {
			questionId: question.questionId,
			optionId: selectedOptionId,
			attempt: question.attempts + 1,
		};
		void sendAnswer(payload);
	}

	function handleRetryNow() {
		setVerdict(null);
		setSelectedOptionId("");
		setAnswerError(null);
		setSyncNotice("");
		setFocusTick((tick) => tick + 1);
	}

	function handleRequeue() {
		setQueue((prev) => (prev.length > 1 ? [...prev.slice(1), prev[0]] : prev));
		setVerdict(null);
		setSelectedOptionId("");
		setAnswerError(null);
		setSyncNotice("");
		setFocusTick((tick) => tick + 1);
	}

	function handleAdvanceAfterVerdict(skipAllRemaining = false) {
		if (!session) return;
		const nextQueue = queue.slice(1);
		setVerdict(null);
		setSelectedOptionId("");
		setAnswerError(null);
		setSyncNotice("");
		if (skipAllRemaining || nextQueue.length === 0) {
			setQueue([]);
			const mustSkip = skipAllRemaining || session.remaining > 0;
			void runComplete(session.sessionId, mustSkip);
			return;
		}
		setQueue(nextQueue);
		setFocusTick((tick) => tick + 1);
	}

	const correctAnswerSummary = (() => {
		if (!revealedCorrectId) return "";
		const idx = question.options.findIndex((option) => option.optionId === revealedCorrectId);
		if (idx < 0) return "";
		const letter = String.fromCharCode(65 + idx);
		if (isWordToVideo) return ` Đáp án đúng là Video ${letter}.`;
		return ` Đáp án đúng là “${question.options[idx].label}” (${letter}).`;
	})();

	return (
		<>
			<section className="study-panel" data-testid="practice-question" data-direction={question.direction}>
				<div className="study-practice-heading">
					<div className="study-practice-tags">
						<span className="study-pill">
							<Puzzle size={15} aria-hidden="true" />
							{isWordToVideo ? "Luyện tập · Từ → Video" : "Luyện tập · Video → Nghĩa"}
						</span>
						{isRetryQuestion && (
							<span className="study-retry-pill">
								Luyện lại câu sai · Lần {question.attempts}/{MAX_PRACTICE_ATTEMPTS}
							</span>
						)}
					</div>
					<span>
						Câu {Math.min(doneCount + 1, totalQuestions)} / {totalQuestions}
					</span>
				</div>

				{syncNotice && (
					<p className="study-sync-notice" role="status">
						{syncNotice}
					</p>
				)}

				{isWordToVideo ? (
					<>
						<div className="study-prompt">
							<p>Hãy chọn video ký hiệu đúng với từ:</p>
							<h1 ref={headingRef} tabIndex={-1}>
								{question.prompt.label}
							</h1>
						</div>
						<h2 className="study-answer-title">Ô đáp án của bạn</h2>
						<section
							aria-label="Video đáp án của bạn"
							className={`study-drop ${selectedVideoOption ? "selected" : ""}`}
							onDragOver={(event) => event.preventDefault()}
							onDrop={(event) => {
								event.preventDefault();
								selectOption(event.dataTransfer.getData("text/plain"));
							}}
						>
							{selectedVideoOption ? (
								<>
									<strong className="study-answer-label">
										<Check size={20} aria-hidden="true" />
										Đã chọn Video {String.fromCharCode(65 + selectedVideoIndex)}
									</strong>
									<div className="study-answer-video">
										<SignVideo
											key={`ans-${session.sessionId}-${question.questionId}-${selectedVideoOption.optionId}`}
											src={selectedVideoOption.videoUrl}
											poster={selectedVideoOption.posterUrl || undefined}
											label={`Video đáp án ${String.fromCharCode(65 + selectedVideoIndex)}`}
											maskAnswer={practiceVideoMask(selectedVideoOption)}
										/>
									</div>
									{!lockedSelection && <span>Chọn hoặc kéo video khác vào đây để thay đổi đáp án</span>}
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
						<div className="study-prompt-video">
							<SignVideo
								key={`prompt-${session.sessionId}-${question.questionId}`}
								src={question.prompt.videoUrl}
								poster={question.prompt.posterUrl || undefined}
								label="Video ký hiệu câu hỏi"
								maskAnswer={practiceVideoMask(question.prompt)}
							/>
						</div>
					</div>
				)}

				{verdict && (
					<p
						ref={feedbackRef}
						tabIndex={-1}
						className={`study-feedback ${verdict.correct ? "correct" : ""}`}
						role="status"
						data-testid="practice-feedback"
					>
						{verdict.correct
							? "Chính xác! Bạn đã chọn đúng ký hiệu."
							: isExhaustedVerdict
								? `Chưa đúng — bạn đã dùng hết ${MAX_PRACTICE_ATTEMPTS} lượt thử cho câu này.${correctAnswerSummary}`
								: hasMoreInQueue
									? `Chưa đúng (lần thử ${verdict.attempts}/${MAX_PRACTICE_ATTEMPTS}). Bạn có thể thử lại ngay hoặc xếp câu này xuống cuối lượt.`
									: `Chưa đúng (lần thử ${verdict.attempts}/${MAX_PRACTICE_ATTEMPTS}). Hãy quan sát lại ký hiệu rồi thử lại.`}
					</p>
				)}

				{answerError && (
					<div ref={errorRef} tabIndex={-1} className="study-inline-alert" role="alert" data-testid="practice-answer-error">
						<AlertCircle size={20} aria-hidden="true" />
						<div>
							<p>{answerError.message}</p>
							{cooldownSeconds > 0 && (
								<p className="study-note" role="status">
									Vui lòng chờ {cooldownSeconds} giây rồi thử lại.
								</p>
							)}
							{pendingAnswer && answerError.retryable && (
								<button
									type="button"
									className="study-button primary"
									disabled={submittingAnswer || cooldownSeconds > 0}
									onClick={() => void sendAnswer(pendingAnswer)}
								>
									<RefreshCw size={16} aria-hidden="true" />
									{cooldownSeconds > 0 ? `Thử lại (${cooldownSeconds}s)` : "Thử lại"}
								</button>
							)}
						</div>
					</div>
				)}
			</section>

			<section className="study-panel" id="study-choices" tabIndex={-1}>
				<div className="study-practice-heading">
					<h2>{isWordToVideo ? "Chọn hoặc kéo video ký hiệu đúng" : "Chọn từ tương ứng với video"}</h2>
					<span>{question.options.length} lựa chọn</span>
				</div>

				{isWordToVideo ? (
					<div className="study-choices">
						{question.options.map((option, position) => {
							const letter = String.fromCharCode(65 + position);
							const isSelected = option.optionId === selectedOptionId;
							const isCorrectOption = Boolean(verdict && revealedCorrectId === option.optionId);
							const isWrongSelected = Boolean(verdict && isSelected && !verdict.correct);
							const toneClass = isCorrectOption ? " is-correct" : isWrongSelected ? " is-wrong" : "";
							return (
								<article
									key={`${session.sessionId}-${question.questionId}-${option.optionId}`}
									className={`study-choice${isSelected ? " active" : ""}${toneClass}`}
									data-option-id={option.optionId}
									data-correct={isCorrectOption ? "true" : undefined}
								>
									<div className="study-choice-video">
										<span className="study-media-tag">
											Video {letter}
											{isCorrectOption ? " · Đáp án đúng" : ""}
										</span>
										<SignVideo
											src={option.videoUrl}
											poster={option.posterUrl || undefined}
											label={`Lựa chọn video ${letter}`}
											maskAnswer={practiceVideoMask(option)}
										/>
									</div>
									<div className="study-choice-footer">
										<span
											className="study-drag-handle"
											data-testid={`drag-choice-${letter}`}
											draggable={!lockedSelection}
											aria-hidden="true"
											onDragStart={(event) => {
												if (lockedSelection) return;
												event.dataTransfer.setData("text/plain", option.optionId);
												event.dataTransfer.effectAllowed = "copy";
											}}
										>
											<GripVertical size={18} aria-hidden="true" />
											Kéo vào ô đáp án
										</span>
										<button
											type="button"
											disabled={lockedSelection}
											aria-pressed={isSelected}
											className="study-pill"
											onClick={() => selectOption(option.optionId)}
										>
											{isSelected ? "Đã chọn" : "Chọn"}
											<span className="sr-only"> Video {letter}</span>
										</button>
									</div>
								</article>
							);
						})}
					</div>
				) : (
					<div className="study-text-choices" data-testid="study-text-choices">
						{question.options.map((option, position) => {
							const letter = String.fromCharCode(65 + position);
							const isSelected = option.optionId === selectedOptionId;
							const isCorrectOption = Boolean(verdict && revealedCorrectId === option.optionId);
							const isWrongSelected = Boolean(verdict && isSelected && !verdict.correct);
							const tone = isCorrectOption ? " is-correct" : isWrongSelected ? " is-wrong" : "";
							return (
								<button
									key={`${session.sessionId}-${question.questionId}-${option.optionId}`}
									type="button"
									disabled={lockedSelection}
									aria-pressed={isSelected}
									className={`study-text-choice${isSelected ? " active" : ""}${tone}`}
									data-option-id={option.optionId}
									data-correct={isCorrectOption ? "true" : undefined}
									onClick={() => selectOption(option.optionId)}
								>
									<span className="study-choice-letter" aria-hidden="true">
										{letter}
									</span>
									<span className="study-choice-copy">
										<strong>{option.label}</strong>
										{isCorrectOption && <span className="study-correct-badge">Đáp án đúng</span>}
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
						{!verdict ? (
							<button
								type="button"
								className="study-button primary"
								disabled={!selectedOptionId || submittingAnswer || Boolean(pendingAnswer)}
								onClick={handleCheckAnswer}
							>
								{submittingAnswer ? "Đang kiểm tra…" : "Kiểm tra đáp án"}
								<Check size={18} aria-hidden="true" />
							</button>
						) : verdict.correct ? (
							<button
								type="button"
								className="study-button primary"
								onClick={() => handleAdvanceAfterVerdict(false)}
							>
								{hasMoreInQueue
									? "Câu tiếp theo"
									: session.remaining > 0
										? `Xem kết quả (bỏ qua ${session.remaining} câu hết lượt)`
										: "Xem kết quả"}
								<ArrowRight size={18} aria-hidden="true" />
							</button>
						) : isExhaustedVerdict ? (
							<button
								type="button"
								className="study-button primary"
								onClick={() => handleAdvanceAfterVerdict(!hasMoreInQueue)}
							>
								{hasMoreInQueue ? "Bỏ qua câu này" : "Bỏ qua & xem kết quả"}
								<ArrowRight size={18} aria-hidden="true" />
							</button>
						) : (
							<>
								{hasMoreInQueue ? (
									<button type="button" className="study-button" onClick={handleRequeue}>
										Xếp cuối lượt
									</button>
								) : (
									verdict.attempts >= 2 && (
										<button
											type="button"
											className="study-button"
											onClick={() => handleAdvanceAfterVerdict(true)}
										>
											Bỏ qua câu này
										</button>
									)
								)}
								<button type="button" className="study-button primary" onClick={handleRetryNow}>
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

function SessionCameraPractice({ question, topicId, sessionId, request, onLoaded, onSkip, onBack, onResync }: {
  question: CameraSessionQuestion; topicId: string; sessionId: string; request: RequestFn;
  onLoaded: (session: PracticeSession) => void; onSkip: () => void; onBack: () => void; onResync: () => void;
}) {
  const [policy, setPolicy] = useState<CameraPolicy | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string>();
  const [saving, setSaving] = useState(false);
  const sampleRef = useRef<HTMLVideoElement>(null);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const refreshPolicy = useCallback(async () => {
    try { const value = await getCameraPolicy(request); if (active.current) { setPolicy(value); setError(""); } }
    catch { if (active.current) setError("Chưa tải được chính sách camera. Hãy thử lại."); }
  }, [request]);
  useEffect(() => { void refreshPolicy(); }, [refreshPolicy]);
  async function attach(attemptId: string) {
    if (saving) return;
    setPending(attemptId); setSaving(true); setError("");
    try {
      await submitPracticeCameraResult(request, sessionId, { questionId: question.questionId, attemptId });
      const fresh = await getPracticeSession(request, sessionId);
      if (active.current) { setPending(undefined); onLoaded(fresh); }
    } catch { if (active.current) setError("Chưa lưu được kết quả camera. Gửi lại kết quả để tiếp tục."); }
    finally { if (active.current) setSaving(false); }
  }
  return <section className="study-panel study-session-camera" aria-label="Thực hành camera cuối bài" data-testid="practice-camera-item">
    <header className="study-session-camera-head">
      <div>
        <span className="study-pill">
          <Camera size={14} aria-hidden="true" />
          {question.required ? "Bắt buộc" : "Tùy chọn"}
        </span>
        <h2>Thực hành camera · {question.prompt.label}</h2>
      </div>
      <p className="study-session-camera-sub">
        {question.required ? "Bắt buộc" : "Tùy chọn"} · Có thể thử lại không giới hạn. Quiz chỉ ghi nhớ khi đúng lần đầu.
      </p>
    </header>
    {question.lastCorrect === false && (
      <p className="study-sync-notice" role="status">
        Lần trước chưa đạt. Hãy thực hiện lại ký hiệu theo mẫu.
      </p>
    )}
    {question.sample && (
      <div className="study-session-sample">
        <span className="study-media-tag">Video mẫu · {question.prompt.label}</span>
        <video
          ref={sampleRef}
          className="study-session-sample-video"
          src={question.sample.videoUrl}
          poster={question.sample.posterUrl || undefined}
          controls
          playsInline
          muted
          preload="metadata"
          tabIndex={0}
          aria-label={`Video mẫu ${question.prompt.label}`}
        />
      </div>
    )}
    {error && (
      <div className="study-inline-alert" role="alert">
        <AlertCircle size={18} aria-hidden="true" />
        <p>{error}</p>
      </div>
    )}
    {!policy && (
      <div className="study-footer-group">
        <button type="button" className="study-button primary" onClick={() => void refreshPolicy()}>
          <RefreshCw size={16} aria-hidden="true" />
          Tải lại chính sách camera
        </button>
      </div>
    )}
    {policy && !saving && !pending && <CameraPracticePanel topicId={topicId} entryId={question.entryId}
      wordLabel={question.prompt.label} wordStage="LEARNING" cameraStatus="NONE" cameraExempt={question.cameraExempt}
      sampleVideoUrl={question.sample?.videoUrl} samplePosterUrl={question.sample?.posterUrl}
      signTemplate={question.signTemplate} policy={{ ...policy, requiredForProgress: question.required }} request={request}
      onAttemptConfirmed={(_, verdict) => { if (verdict.attemptId) void attach(verdict.attemptId); }}
      onReviewSample={() => { sampleRef.current?.scrollIntoView({ block: "center" }); sampleRef.current?.focus(); }} onPolicyStale={() => {
        void getPracticeSession(request, sessionId).then(onLoaded).catch(() => setError("Hãy tải lại phiên luyện tập."));
        void refreshPolicy();
      }} />}
    {saving && <p className="study-save-status" role="status">Đang lưu kết quả camera…</p>}
    <footer className="study-footer study-session-camera-actions">
      <div className="study-footer-group">
        <button type="button" className="study-button" disabled={saving} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Quay lại bài học
        </button>
        {!question.required && (
          <button type="button" className="study-button study-button-subtle" disabled={saving || !!pending} onClick={onSkip}>
            Bỏ qua camera tùy chọn
          </button>
        )}
      </div>
      <div className="study-footer-group">
        {error && (
          <button type="button" className="study-button" disabled={saving} onClick={onResync}>
            <RefreshCw size={16} aria-hidden="true" />
            Đồng bộ lại phiên luyện tập
          </button>
        )}
        {pending && !saving && (
          <button type="button" className="study-button primary" onClick={() => void attach(pending)}>
            <RefreshCw size={16} aria-hidden="true" />
            Gửi lại kết quả camera
          </button>
        )}
      </div>
    </footer>
  </section>;
}

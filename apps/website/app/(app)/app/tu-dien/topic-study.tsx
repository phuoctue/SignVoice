"use client";

import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	BookOpen,
	Camera,
	CheckCircle2,
	ChevronDown,
	Eye,
	Info,
	Lightbulb,
	ListChecks,
	LockKeyhole,
	Maximize2,
	Play,
	Puzzle,
	RotateCcw,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOnlineRetry } from "../../../../lib/use-online-retry";
import { SignTutor } from "../../../../components/learning-support";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import { ImageLightbox, type LightboxImage, safeLightboxImageSrc } from "../../../../components/ui-app/image-lightbox";
import { SignVideo } from "../../../../components/ui/sign-video";
import { record } from "../../../../lib/auth-session";
import {readStudyCursor, saveStudyCursor, type StudyCursor} from '../../../../lib/study-cursor';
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
	clearPracticeSessionId,
	type PracticeCompletionResult,
	practiceSessionStorageKey,
	readPracticeSessionId,
} from "../../../../lib/practice-session-api";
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
	locateStudyPosition,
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

function writeSeenIds(storageKey: string, ids: ReadonlySet<string>) {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(storageKey, JSON.stringify([...ids]));
	} catch {
		// Local seen state is best-effort when storage is restricted.
	}
}

const VideoPractice = dynamic(() => import("./video-practice"), {
  loading: () => <section className="study-panel" role="status" aria-label="Đang chuẩn bị luyện tập">
    <span className="app-skeleton-line app-skeleton-title" />
    <span className="app-skeleton-line app-skeleton-mid" />
  </section>,
});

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
		if (initialWordId && initialPage && initialPage >= 1 && initialPage <= 10000) return initialPage;
		return 1;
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
	const cursorRef = useRef<StudyCursor | null>(null);
	const cursorLoaded = useRef(false);
	const resumeAnchor = useRef<string | null>(null);
	const [cursorConflict, setCursorConflict] = useState<StudyCursor | null>(null);
	const [cursorStatus, setCursorStatus] = useState('');
	const [cursorRetry, setCursorRetry] = useState(0);
	const cursorSave = useRef<AbortController | null>(null);
	useOnlineRetry(Boolean(error), () => setRevision(value => value + 1));
	const [unresolvedWordMessage, setUnresolvedWordMessage] = useState("");
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
	const [stepsExpanded, setStepsExpanded] = useState(false);
	const [tipOpen, setTipOpen] = useState(false);
	const [activeFrame, setActiveFrame] = useState(0);
	const [lightboxOpen, setLightboxOpen] = useState(false);
	const [focusTick, setFocusTick] = useState(0);

	const resume = useRef(!initialPage && !initialWordId);
	const initialWordPending = useRef(initialWordId);
	const legacyPagePending = useRef(!initialWordId ? initialPage : undefined);
	const initialStepPending = useRef(initialStep);
	const prefetchedTopicRef = useRef<{ page: number; topic: Topic; policy: CameraPolicy } | null>(null);
	const previousPage = useRef(false);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const lessonListRef = useRef<HTMLDialogElement>(null);
	const lessonListToggleRef = useRef<HTMLButtonElement>(null);
	const stepsToggleRef = useRef<HTMLButtonElement>(null);
	const zoomButtonRef = useRef<HTMLButtonElement>(null);
	const refreshAbortRef = useRef<AbortController | null>(null);
	const seenIdsRef = useRef(seenIds);
	seenIdsRef.current = seenIds;

	useEffect(() => () => {refreshAbortRef.current?.abort(); cursorSave.current?.abort();}, []);

	useEffect(() => {
		if (busy || !data?.items.length) return;
		const dialog = lessonListRef.current;
		if (!dialog) return;
		const mobile = window.matchMedia("(max-width: 839px)");
		function syncList() {
			if (!dialog) return;
			const modal = dialog.matches(":modal");
			if (dialog.open && (mobile.matches !== modal || (mobile.matches && !mobileMenuOpen))) dialog.close();
			if (!dialog.open && !mobile.matches) dialog.show();
			else if (!dialog.open && mobileMenuOpen) dialog.showModal();
		}
		syncList();
		mobile.addEventListener("change", syncList);
		return () => mobile.removeEventListener("change", syncList);
	}, [mobileMenuOpen, busy, data]);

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
			if (!cursorLoaded.current && topic.enrolled) {
				try {
					const cursor = await readStudyCursor(request, id, controller.signal);
					if (controller.signal.aborted) return;
					cursorRef.current = cursor;
					resumeAnchor.current = cursor.entryId;
					cursorLoaded.current = true;
					// Server identity wins over stale account-local storage on normal resume.
					if (resume.current && cursor.version > 0) {
						const local = savedPositionPending.current;
						if (local?.pending && local.wordId !== cursor.entryId) {
							setCursorConflict(cursor);
						} else {
						savedPositionPending.current = undefined;
						resume.current = false;
						initialWordPending.current = cursor.entryId ?? undefined;
						if (cursor.page !== page) {setPage(cursor.page); return;}
						}
					}
				} catch {
					if (controller.signal.aborted) return;
					setCursorStatus('Chưa đồng bộ vị trí. Vị trí trên máy vẫn được giữ.');
				}
			}

			for (const item of topic.items) {
				cachedWordsRef.current.set(item.id, item);
			}

			const saved = resume.current ? savedPositionPending.current : undefined;
			const legacyPage = legacyPagePending.current;
			if (saved || legacyPage !== undefined) {
				const located = await locateStudyPosition(
					saved ? { wordId: saved.wordId } : { legacyPage }, page, topic,
					(candidatePage) => request(topicPageUrl(id, candidatePage, "ALL"), decodeTopic, { signal: controller.signal }),
					wordId => readStudyCursor(request, id, controller.signal, wordId),
				);
				if (controller.signal.aborted) return;
				legacyPagePending.current = undefined;
				if (located) {
					if (!saved) initialWordPending.current = located.wordId;
					if (located.page !== page) {
						prefetchedTopicRef.current = { page: located.page, topic: located.topic, policy: loadedPolicy };
						setPage(located.page);
						return;
					}
				} else {
					// Missing/deleted positions return safely to the beginning.
					savedPositionPending.current = undefined;
					resume.current = false;
					if (page !== 1) {
						setPage(1);
						return;
					}
				}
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
					const located = await locateStudyPosition({wordId: requestedWord}, page, topic,
						candidatePage => request(topicPageUrl(id, candidatePage, 'ALL'), decodeTopic, {signal: controller.signal}),
						wordId => readStudyCursor(request, id, controller.signal, wordId));
					if (controller.signal.aborted) return;
					if (located && located.page !== page) {
						prefetchedTopicRef.current = {page: located.page, topic: located.topic, policy: loadedPolicy};
						setPage(located.page); return;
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
				if (cursorRef.current?.entryId !== requestedWord && !isLessonUnlockedForPolicy(topic.items, requestedIdx, currentSeen, gateRequired, loadedPolicy)) {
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
			pageSize: data.pageSize,
			pending: cursorRef.current?.entryId !== selected,
		});
	}, [accountId, busy, data, finished, page, positionKey, selected]);

	useEffect(() => {
		if (busy || !data?.enrolled || !selected || finished || cursorConflict) return;
		if (cursorRef.current?.entryId === selected && cursorRef.current.version > 0 && !cursorRetry) return;
		const controller = new AbortController();
		cursorSave.current = controller;
		const timer = setTimeout(() => {
			setCursorStatus('Đang lưu vị trí…');
			void (async () => {
				if (!cursorLoaded.current) {
					const latest = await readStudyCursor(request, id, controller.signal);
					if (controller.signal.aborted) return;
					cursorRef.current = latest; cursorLoaded.current = true;
					if (latest.version > 0 && latest.entryId !== selected) {setCursorConflict(latest); setCursorStatus(''); return;}
				}
				const result = await saveStudyCursor(request, id, selected, cursorRef.current?.version ?? 0, controller.signal);
				if (controller.signal.aborted) return;
				if (result.conflict) {setCursorConflict(result.cursor); setCursorStatus('');}
				else {
					cursorRef.current = result.cursor; setCursorStatus('Đã lưu vị trí');
					writeStudyPosition(positionKey, {accountId: accountId || 'anon', page, wordId: selected, pageSize: data.pageSize});
				}
			})().catch(() => {
				if (!controller.signal.aborted) setCursorStatus('Chưa đồng bộ · vị trí đang chờ đồng bộ.');
			});
		}, 600);
		return () => {clearTimeout(timer); controller.abort();};
	}, [accountId, page, positionKey, busy, data, finished, selected, id, request, cursorConflict, cursorRetry]);

	useEffect(() => {
		const retry = () => setCursorRetry(value => value + 1);
		window.addEventListener('online', retry);
		return () => window.removeEventListener('online', retry);
	}, []);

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
	const guidance = word ? word.instructionText?.trim() || splitSource(word.notes).note : "";

	const requiredForProgress = cameraPolicy.requiredForProgress;
	const scoreThresholdPoints = Math.round(cameraPolicy.thresholds.score * 100);
	const hasPractice = words.length > 0 && page === data?.pages && !unavailablePages.has(page);
	function canOpenLesson(position: number, seen: ReadonlySet<string> = seenIds) {
		if (isLessonUnlockedForPolicy(words, position, seen, requiredForProgress, cameraPolicy)) return true;
		const anchor = words.findIndex(item => item.id === resumeAnchor.current);
		return !requiredForProgress && anchor >= 0 && position >= anchor && position < words.length &&
			words.slice(anchor, position).every(item => isWordSeen(item, seen));
	}
	const wordUnlocked = Boolean(
		word && canOpenLesson(index),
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
					(index > 0 && !canOpenLesson(index - 1))
				)),
	);
	const complete = data?.summary.remembered ?? 0;
	const total = data?.summary.total ?? 0;
	const percent = total ? Math.round((complete / total) * 100) : 0;
	const offset = (page - 1) * (data?.pageSize ?? 20);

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
		if (!canOpenLesson(targetIndex)) return;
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
		if (!word || !canOpenLesson(index)) return;
		if (lessonStep === "WATCH" && needsCameraStep) {
			markWordSeen(word);
			setLessonStep("CAMERA");
			setFocusTick((tick) => tick + 1);
			return;
		}
		const nextSeen = markWordSeen(word);
		let unlockedNext =
			index + 1 < words.length &&
			canOpenLesson(index + 1, nextSeen);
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
					{!busy && !!words.length && <button
						ref={lessonListToggleRef}
						type="button"
						className="study-list-toggle study-button"
						aria-expanded={mobileMenuOpen}
						aria-controls="study-lesson-list"
						onClick={() => setMobileMenuOpen(true)}
						data-testid="study-list-toggle"
					><ListChecks size={18} aria-hidden="true" />Danh sách bài</button>}
					<span className="study-pill">
						{practice ? "Luyện tập" : unresolvedWordMessage ? `Trang ${page}/${data?.pages ?? 1}` : `${lessonPosition}/${lessonTotal}`}
					</span>
					<span className="study-header-percent">
						Đã nhớ <strong>{percent}%</strong>
					</span>
				</div>
			</header>
			<progress className="study-top-track" value={complete} max={total || 1} aria-label="Tiến độ ghi nhớ chủ đề" />
			{!busy && data?.enrolled && <section className="study-panel" aria-label="Vị trí học">
				<p role="status" aria-atomic="true">{cursorConflict ? 'Vị trí đã thay đổi trên thiết bị khác' : cursorStatus}</p>
				{cursorConflict ? <div className="study-footer">
					<button type="button" className="study-button" style={{minHeight: 44}} onClick={() => {
						cursorRef.current = cursorConflict; resumeAnchor.current = cursorConflict.entryId;
						initialWordPending.current = cursorConflict.entryId ?? undefined;
						setCursorConflict(null); setCursorStatus('Đã dùng vị trí đã lưu');
						setPage(cursorConflict.page); setRevision(value => value + 1); setFocusTick(value => value + 1);
					}}>Dùng vị trí đã lưu</button>
					<button type="button" className="study-button" style={{minHeight: 44}} onClick={() => {
						cursorRef.current = cursorConflict; resumeAnchor.current = cursorConflict.entryId; setCursorConflict(null); setCursorRetry(value => value + 1);
					}}>Tiếp tục từ đây</button>
				</div> : cursorStatus.includes('đồng bộ') && <button type="button" className="study-button" style={{minHeight: 44}}
					onClick={() => setCursorRetry(value => value + 1)}>Thử đồng bộ lại</button>}
			</section>}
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
										Quay lại chủ đề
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
												<SignTutor key={word.id} request={request} entryId={word.id} word={word.word} definition={copy?.meaning} example={copy?.example} topic={word.categoryName} siblings={words.filter(v=>v.id!==word.id).map(v=>({word:v.word,definition:v.definition||""}))} />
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
														describedBy={[copy?.meaning && 'study-sign-meaning', guidance && 'study-sign-guidance'].filter(Boolean).join(' ') || undefined}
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
													{word.learningGoal && <section className="study-section"><h2>Mục tiêu</h2><p className="study-text">{word.learningGoal}</p></section>}
													{word.socialUse && <section className="study-section"><h2>Ứng dụng trong xã hội</h2><p className="study-text">{word.socialUse}</p></section>}
													{copy?.meaning && (
														<section className="study-section">
															<h2>
																<BookOpen size={16} aria-hidden="true" />
																Nghĩa
															</h2>
															<p id="study-sign-meaning" className="study-text">{copy.meaning}</p>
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
															<p id="study-sign-guidance" className="study-text">{guidance}</p>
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

					<dialog ref={lessonListRef} id="study-lesson-list" className="study-panel study-sidebar" aria-label="Danh sách bài học"
						onClose={() => {
							if (lessonListRef.current?.open) return;
							setMobileMenuOpen(false);
							if (mobileMenuOpen && window.matchMedia("(max-width: 839px)").matches) lessonListToggleRef.current?.focus();
						}}>
						<button
							type="button"
							className="study-mobile-toggle"
							onClick={() => setMobileMenuOpen(false)}
						>
							<span className="study-mobile-toggle-title">
								<ListChecks size={18} aria-hidden="true" />
								<span>
									Đóng danh sách bài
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
									const unlocked = canOpenLesson(position);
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
					</dialog>
				</div>
			)}
		</div>
	);
}

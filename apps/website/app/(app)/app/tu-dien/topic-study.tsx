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
import { useLocale } from "next-intl";
import { StudyEnglishMeaning, StudyVslNote } from "../../../../components/study-word-meaning";
import { useT } from "../../../../lib/i18n/client";
import { useStudyLabel } from "../../../../lib/i18n/study-label";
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
import { CameraPracticeLoading } from "./camera-practice/camera-practice-loading";
import { LearningError, LearningPager } from "./learn-controls";

const CameraPracticePanel = dynamic(
	() => import("./camera-practice/camera-practice-panel").then((mod) => mod.CameraPracticePanel),
	{
		ssr: false,
		loading: () => <CameraPracticeLoading />,
	},
);
import {
	decodeTopic,
	locateStudyPosition,
	readStudyPosition,
	resolveResumeTarget,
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

function PracticeLoading() {
  const t = useT("learningStudy");
  return <section className="study-panel" role="status" aria-label={t("preparingPractice")}>
    <span className="app-skeleton-line app-skeleton-title" />
    <span className="app-skeleton-line app-skeleton-mid" />
  </section>;
}

const TopicSentencePractice = dynamic(() => import("./topic-sentence-practice"), {
  loading: () => <PracticeLoading />,
});

type TopicStudyProps = {
	id: string;
	initialPage?: number;
	initialWordId?: string;
	initialStep?: "WATCH" | "CAMERA";
	assignmentId?: string;
};

export default function TopicStudy(props: TopicStudyProps) {
	const { id: accountId, request } = useAppAccount();
	return (
		<TopicStudySession
			key={`${seenStorageKey(accountId, props.id)}:${props.assignmentId ?? ""}`}
			{...props}
			accountId={accountId}
			request={request}
		/>
	);
}

function TopicStudySession({
	id,
	initialPage,
	initialWordId,
	initialStep,
	assignmentId,
	accountId,
	request,
}: TopicStudyProps & {
	accountId: string | null;
	request: RequestFn;
}) {
	const isAssignmentContext = Boolean(assignmentId);
	const practiceScope = assignmentId ? `${id}:hw:${assignmentId}` : id;
	const t = useT("learningStudy");
	const locale = useLocale();
	const label = useStudyLabel();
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
	const [cursorStatus, setCursorStatus] = useState<'' | 'cursorKept' | 'cursorSaving' | 'cursorSaved' | 'cursorPending' | 'cursorUsedSaved'>('');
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
						request(topicPageUrl(id, page, "ALL", assignmentId), decodeTopic, { signal: controller.signal }),
						getCameraPolicy(request, controller.signal).catch(() => DEFAULT_CAMERA_POLICY),
					]);
			let topic = loadedTopic;
			if (!topic.enrolled && topic.total > 0) {
				await request(`/api/v1/learning/topics/${id}/start`, record, {
					method: "POST",
					...(assignmentId ? { body: { assignmentId } } : {}),
					signal: controller.signal,
				});
				topic = { ...topic, enrolled: true };
			}
			if (controller.signal.aborted) return;

			setCameraPolicy(loadedPolicy);
			const gateRequired = loadedPolicy.requiredForProgress;
			if (!cursorLoaded.current && topic.enrolled) {
				try {
					const cursor = await readStudyCursor(request, id, controller.signal, undefined, assignmentId);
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
					setCursorStatus('cursorKept');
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
					(candidatePage) => request(topicPageUrl(id, candidatePage, "ALL", assignmentId), decodeTopic, { signal: controller.signal }),
					wordId => readStudyCursor(request, id, controller.signal, wordId, assignmentId),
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
						candidatePage => request(topicPageUrl(id, candidatePage, 'ALL', assignmentId), decodeTopic, {signal: controller.signal}),
						wordId => readStudyCursor(request, id, controller.signal, wordId, assignmentId));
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
							? t("couldnTFindTheWord")
							: t("couldnTFindTheRequested"),
					);
					return;
				}
				if (!isAssignmentContext && cursorRef.current?.entryId !== requestedWord && !isLessonUnlockedForPolicy(topic.items, requestedIdx, currentSeen, gateRequired, loadedPolicy)) {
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
							? t("thisWordIsLockedComplete")
							: t("thisWordIsLockedComplete2"),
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
					? readPracticeSessionId(practiceSessionStorageKey(accountId, practiceScope, page), { accountId, topicId: practiceScope, page })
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
					setError(t("couldnTLoadTheLesson"));
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) setBusy(false);
			});
		return () => controller.abort();
	}, [accountId, assignmentId, id, isAssignmentContext, page, policyRevision, practiceScope, revision, request]);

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
			setCursorStatus('cursorSaving');
			void (async () => {
				if (!cursorLoaded.current) {
					const latest = await readStudyCursor(request, id, controller.signal, undefined, assignmentId);
					if (controller.signal.aborted) return;
					cursorRef.current = latest; cursorLoaded.current = true;
					if (latest.version > 0 && latest.entryId !== selected) {setCursorConflict(latest); setCursorStatus(''); return;}
				}
				const result = await saveStudyCursor(request, id, selected, cursorRef.current?.version ?? 0, controller.signal, assignmentId);
				if (controller.signal.aborted) return;
				if (result.conflict) {setCursorConflict(result.cursor); setCursorStatus('');}
				else {
					cursorRef.current = result.cursor; setCursorStatus('cursorSaved');
					writeStudyPosition(positionKey, {accountId: accountId || 'anon', page, wordId: selected, pageSize: data.pageSize});
				}
			})().catch(() => {
				if (!controller.signal.aborted) setCursorStatus('cursorPending');
			});
		}, 600);
		return () => {clearTimeout(timer); controller.abort();};
	}, [accountId, assignmentId, page, positionKey, busy, data, finished, selected, id, request, cursorConflict, cursorRetry]);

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

	const requiredForProgress = isAssignmentContext ? false : cameraPolicy.requiredForProgress;
	const scoreThresholdPoints = Math.round(cameraPolicy.thresholds.score * 100);
	const hasPractice = words.length > 0 && (isAssignmentContext || page === data?.pages) && !unavailablePages.has(page);
	function canOpenLesson(position: number, seen: ReadonlySet<string> = seenIds) {
		if (isAssignmentContext && position >= 0 && position < words.length) return true;
		if (isLessonUnlockedForPolicy(words, position, seen, requiredForProgress, cameraPolicy)) return true;
		const anchor = words.findIndex(item => item.id === resumeAnchor.current);
		return !requiredForProgress && anchor >= 0 && position >= anchor && position < words.length &&
			words.slice(anchor, position).every(item => isWordSeen(item, seen));
	}
	const wordUnlocked = Boolean(
		word && canOpenLesson(index),
	);
	const hasCameraPath = Boolean(!isAssignmentContext && word && hasCameraPracticeStep(word, cameraPolicy));
	const wordCameraCleared = Boolean(word && isWordCameraCleared(word, cameraPolicy));
	const needsCameraStep = Boolean(hasCameraPath && !wordCameraCleared);
	const pageSeenComplete = words.length > 0 && words.every((item) => isWordSeen(item, seenIds));
	const pageReadyForPractice =
		words.length > 0 &&
		(isAssignmentContext ||
			(pageSeenComplete &&
				(!requiredForProgress ||
					words.every((item) => item.unlocked !== false && isWordCameraCleared(item, cameraPolicy)))));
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
					alt: t("signStep", { word: word.word, step: idx + 1, total: copy.frames.length }),
					caption: t("step", { step: idx + 1, total: copy.frames.length }),
				},
			];
		});
	}, [copy, word, t]);

	function openPractice() {
		const storedId = readPracticeSessionId(practiceSessionStorageKey(accountId, practiceScope, page), {
			accountId,
			topicId: practiceScope,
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
		clearPracticeSessionId(practiceSessionStorageKey(accountId, practiceScope, page));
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
							: verdict.bypass && verdict.unlocked && (verdict.bypassReason === 'NO_CAMERA' || verdict.bypassReason === 'PERMISSION_DENIED')
								? ("NOT_APPLICABLE" as const)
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
		clearPracticeSessionId(practiceSessionStorageKey(accountId, practiceScope, page));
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
				const verdict = await submitCameraAttempt(
					request,
					id,
					assignmentId ? { ...payload, assignmentId } : payload,
				);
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
			void request(topicPageUrl(id, page, "ALL", assignmentId), decodeTopic, { signal: controller.signal })
				.then((fresh) => {
					if (controller.signal.aborted) return;
					for (const item of fresh.items) cachedWordsRef.current.set(item.id, item);
					setData(fresh);
				})
				.catch(() => {
					// Keep the already-applied completion stages when background refresh fails.
				});
		},
		[assignmentId, id, page, request],
	);

	const primaryButtonText = label(
		nextLessonButtonLabel({
			isLastOnPage: index === words.length - 1,
			hasPractice,
			hasNextPage: page < (data?.pages ?? 1),
		}),
	);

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
			? { label: t("stage_REMEMBERED"), tone: "remembered" }
			: word.stage === "REVIEW"
				? { label: t("stage_REVIEW"), tone: "review" }
				: seenIds.has(word.id)
					? { label: t("viewed"), tone: "seen" }
					: { label: t("stage_LEARNING"), tone: "learning" }
		: undefined;

	const phaseIndicator =
		word && hasCameraPath
			? lessonStep === "CAMERA"
				? wordCameraCleared
					? { label: t("cameraPassed"), tone: "cleared" }
					: { label: t("step22CameraPractice"), tone: "watch" }
				: wordCameraCleared
					? { label: t("cameraPassed"), tone: "cleared" }
					: { label: t("step12WatchVideo"), tone: "watch" }
			: undefined;

	return (
		<div className={`topic-study${!busy && data && words.length > 0 && !finished && !practice && !unresolvedWordMessage && word ? " has-sticky-bar" : ""}`} data-testid="topic-study">
			<AppHeaderContent title={t("currentlyLearning")} />
			<header className="study-header">
				<AppLink href={`/app/tu-dien/chu-de/${id}`} className="study-back">
					<ArrowLeft size={18} aria-hidden="true" />
					<span className="study-back-name">{data?.name ?? t("topicLesson")}</span>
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
					><ListChecks size={18} aria-hidden="true" />{t("lessonList")}</button>}
					<span className="study-pill">
						{practice ? t("practice") : unresolvedWordMessage ? t("pageOf", { page, pages: data?.pages ?? 1 }) : `${lessonPosition}/${lessonTotal}`}
					</span>
					<span className="study-header-percent">
						{t("remembered")} <strong>{percent}%</strong>
					</span>
				</div>
			</header>
			<progress className="study-top-track" value={complete} max={total || 1} aria-label={t("topicMemoryProgress")} />
			{!busy && data?.enrolled && (
				<section
					className="study-panel study-cursor-bar"
					aria-label={t("studyPosition")}
					data-empty={!cursorConflict && !cursorStatus ? "true" : undefined}
				>
					<p role="status" aria-atomic="true">{cursorConflict ? t("positionChangedOnAnotherDevice") : cursorStatus && t(cursorStatus)}</p>
					{cursorConflict ? <div className="study-footer">
						<button type="button" className="study-button" onClick={() => {
							cursorRef.current = cursorConflict; resumeAnchor.current = cursorConflict.entryId;
							initialWordPending.current = cursorConflict.entryId ?? undefined;
							setCursorConflict(null); setCursorStatus('cursorUsedSaved');
							setPage(cursorConflict.page); setRevision(value => value + 1); setFocusTick(value => value + 1);
						}}>{t("useSavedPosition")}</button>
						<button type="button" className="study-button" onClick={() => {
							cursorRef.current = cursorConflict; resumeAnchor.current = cursorConflict.entryId; setCursorConflict(null); setCursorRetry(value => value + 1);
						}}>{t("continueFromHere")}</button>
					</div> : (cursorStatus === 'cursorKept' || cursorStatus === 'cursorPending') && <button type="button" className="study-button"
						onClick={() => setCursorRetry(value => value + 1)}>{t("retrySync")}</button>}
				</section>
			)}
			{busy && (
				<div className="study-layout" role="status" aria-label={t("loadingLesson")}>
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
					<h1>{t("thisTopicHasNoSigns")}</h1>
					<AppLink href="/app/tu-dien">{t("exploreOtherTopics")}</AppLink>
				</section>
			)}
			{!busy && data && !!words.length && (
				<div className="study-layout">
					<div className="study-content">
						{finished ? (
							<section className="study-panel study-finish" role="status">
								<CheckCircle2 size={48} aria-hidden="true" />
								<h1 ref={headingRef} tabIndex={-1}>
									{t("youVeViewedTheWhole")}
								</h1>
								<p>
									{t("finishedSummary", { complete, total })}
								</p>
								<div className="study-footer study-finish-actions">
									<AppLink href="/app/tu-dien" className="study-button primary">
										{t("exploreOtherTopics")}
										<ArrowRight size={18} aria-hidden="true" />
									</AppLink>
								</div>
							</section>
						) : practice ? (
							<TopicSentencePractice
								key={`${practiceScope}-${page}`}
								topicId={id}
								accountId={accountId}
								page={page}
								pages={data.pages}
								wordLookup={wordLookup}
								initialSessionId={resumeSessionId}
								storageScope={practiceScope}
								assignmentId={assignmentId}
								request={request}
								back={() => {
									clearPracticeSessionId(practiceSessionStorageKey(accountId, practiceScope, page));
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
									{t("couldnTOpenTheRequested")}
								</h1>
								<p>{unresolvedWordMessage}</p>
								<div className="study-footer study-finish-actions">
									<AppLink href={`/app/tu-dien/chu-de/${id}`} className="study-button">
										{t("backToTopic")}
									</AppLink>
								</div>
							</section>
						) : (
							word && (
								<>
									{hasCameraPath && (
										<fieldset
											className="study-step-switcher"
											data-testid="study-step-switcher"
										>
											<legend className="sr-only">{t("lessonStepSwitcher")}</legend>
											<button
												type="button"
												className={`study-step-tab${lessonStep === "WATCH" ? " is-active" : ""}`}
												aria-pressed={lessonStep === "WATCH"}
												onClick={() => {
													if (lessonStep !== "WATCH") handleReviewSample();
												}}
											>
												<Play size={15} aria-hidden="true" />
												<span>{t("watchSampleTab")}</span>
											</button>
											<button
												type="button"
												className={`study-step-tab${lessonStep === "CAMERA" ? " is-active" : ""}`}
												aria-pressed={lessonStep === "CAMERA"}
												onClick={() => {
													if (lessonStep !== "CAMERA") {
														markWordSeen(word);
														setLessonStep("CAMERA");
														setFocusTick((tick) => tick + 1);
													}
												}}
											>
												<Camera size={15} aria-hidden="true" />
												<span>{t("cameraPractice")}</span>
											</button>
										</fieldset>
									)}
									{lessonStep === "CAMERA" && hasCameraPath ? (
									<div className="study-camera-step" data-testid="study-camera-step">
											<div className="study-camera-step-nav">
												<button
													type="button"
													className="study-back-to-video"
													onClick={handleReviewSample}
													data-testid="study-back-to-video-btn"
												>
													<ArrowLeft size={16} aria-hidden="true" />
													{t("backToVideo")}
												</button>
											</div>

											<section className="study-lesson-bar">
												<h1 ref={headingRef} tabIndex={-1}>
													{t("lessonTitle", { position: String(lessonPosition).padStart(2, "0"), word: word.word })}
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
												assignmentId={assignmentId}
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
												aria-label={t("lessonNavigation")}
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
														<span className="study-action-prev-label">{t("watchVideoAgain")}</span>
													</button>

													<div className="study-action-center">
														<span className="study-position-pill" data-testid="study-position-count">
															<span className="sr-only">{t("lesson2")} </span>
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
																? t("reachToUnlockTheNext", { points: scoreThresholdPoints })
																: t("continueRightArrowKey")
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
														? t("cameraPracticePassedSelectTo")
														: t("reachToUnlockTheNext2", { points: scoreThresholdPoints })}
												</p>
											</section>
										</div>
									) : (
										<div className="study-watch-step" data-testid="study-watch-step">
											<section className="study-lesson-bar">
												<h1 ref={headingRef} tabIndex={-1}>
													{t("lessonTitle", { position: String(lessonPosition).padStart(2, "0"), word: word.word })}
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
															{t("cameraPracticed")}
														</span>
													)}
												</div>
											</section>

											<section className="study-media" aria-label={t("sampleSign", { word: word.word })}>
												<span className="study-media-tag">{t("sampleSign2")}</span>
												{word.videoPath ? (
													<SignVideo
														key={word.id}
														src={word.videoPath}
														poster={word.posterPath}
														label={t("sampleVideo", { word: word.word })}
														describedBy={[copy?.meaning && 'study-sign-meaning', guidance && 'study-sign-guidance'].filter(Boolean).join(' ') || undefined}
													/>
												) : (
													<>
														<LearningPhoto src={word.posterPath ?? word.imagePaths[0]} word={word.word} cover />
														<p className="study-media-missing">
															{t("thisSignHasNoVideo")}
														</p>
													</>
												)}
											</section>

											<section
												className="study-panel study-action-bar"
												aria-label={t("lessonNavigation")}
												data-testid="study-action-bar"
											>
												<div className="study-action-row">
													<button
														className="study-button study-action-prev"
														type="button"
														disabled={!canGoPrev}
														aria-keyshortcuts="ArrowLeft"
														title={t("previousLessonLeftArrowKey")}
														onClick={handlePrevLesson}
														data-testid="study-prev-lesson-btn"
													>
														<ArrowLeft size={17} aria-hidden="true" />
														<span className="study-action-prev-label">{t("previousLesson")}</span>
													</button>

													<div className="study-action-center">
														<span
															className="study-position-pill"
															data-testid="study-position-count"
														>
															<span className="sr-only">{t("lesson2")} </span>
															{lessonPosition}/{lessonTotal}
														</span>
														<kbd
															className="study-kbd-hint"
															title={t("shortcutLeftRightArrowKeys")}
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
																? t("openTheCameraPracticeStep")
																: t("continueRightArrowKey")
														}
														onClick={() => void handleNextLesson()}
														data-testid="study-next-lesson-btn"
													>
														{needsCameraStep && <Camera size={17} aria-hidden="true" />}
														<span>{needsCameraStep ? t("cameraPractice") : primaryButtonText}</span>
														<ArrowRight size={17} aria-hidden="true" />
													</button>
												</div>

												{!hasCameraPath ? (
													<p className="study-action-note study-camera-skip-note" data-testid="camera-skip-note">
														{word.cameraExempt
															? t("thisWordDoesnTNeed")
															: t("noCameraSampleForThis")}
													</p>
												) : (
													<p className="study-action-note" data-testid="study-next-lesson-note">
														{needsCameraStep
															? t("studyTheSignCloselyThen", { points: scoreThresholdPoints })
															: word.stage === "LEARNING"
																? hasPractice
																	? t("cameraPracticePassedFinishThe")
																	: t("cameraPracticePassedAndReady")
																: t("reviewingALearnedSignYour")}
													</p>
												)}
											</section>


											<article className="study-panel study-details">
												<div className="study-details-body">
													{word.learningGoal && <section className="study-section"><h2>{t("goal")}</h2><p className="study-text">{word.learningGoal}</p></section>}
													{word.socialUse && <section className="study-section"><h2>{t("useInEverydayLife")}</h2><p className="study-text">{word.socialUse}</p></section>}
													<StudyEnglishMeaning meaning={word.meaningEn} />
													<StudyVslNote />
													{copy?.meaning && (
														<section className="study-section">
															<h2>
																<BookOpen size={16} aria-hidden="true" />
																{t("meaning")}
															</h2>
															<p id="study-sign-meaning" className="study-text" lang={locale === "en" ? "vi" : undefined}>{copy.meaning}</p>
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
															<h2>{t("example")}</h2>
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
															<h2>{t("instructions")}</h2>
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
																	? t("hideSteps")
																	: t("showSteps", { count: copy.frames.length })}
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
														<span>{t("studyTip")}</span>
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
															<span>{t("redoCameraPractice")}</span>
														</button>
													)}
												</div>

												{stepsExpanded && copy && copy.frames.length > 0 && (
													<section
														id="study-steps-strip"
														className="study-steps-panel"
														aria-label={t("framesInOrder")}
														data-testid="study-steps-strip"
													>
														<div className="study-frames-header">
															<h2>{t("framesInOrder")}</h2>
															{lightboxImages.length > 0 && (
																<button
																	ref={zoomButtonRef}
																	type="button"
																	className="study-zoom-btn"
																	onClick={() => setLightboxOpen(true)}
																	data-testid="study-zoom-btn"
																>
																	<Maximize2 size={14} aria-hidden="true" />
																	{t("zoomFrame", { step: Math.min(activeFrame, copy.frames.length - 1) + 1, total: copy.frames.length })}
																</button>
															)}
														</div>
														<div className="study-images">
															{copy.frames.map((src, frameIndex) => {
																const selectedFrame = activeFrame === frameIndex;
																const stepLabel = t("step", { step: frameIndex + 1, total: copy.frames.length });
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
															{t("slowTheVideoDownIn")}
														</p>
													</aside>
												)}

												{(copy?.source || word.stage === "REVIEW") && (
													<div className="study-meta-foot">
														{copy?.source && <p className="study-source">{copy.source}</p>}
														{word.stage === "REVIEW" && (
															<p className="study-review-note">
																{t("statusIsNeedsReviewReviewing")}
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
									)}
								</>
							)
						)}
					</div>

					<dialog ref={lessonListRef} id="study-lesson-list" className="study-panel study-sidebar" aria-label={t("lessonList2")}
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
									{t("closeLessonList")}
								</span>
							</span>
							<ChevronDown
								size={18}
								aria-hidden="true"
								className={`study-mobile-chevron${mobileMenuOpen ? " rotated" : ""}`}
							/>
						</button>

						<div id="study-sidebar-body" className="study-sidebar-body">
							<h2>{t("lessonList2")}</h2>
							<div className="study-progress-label">
								<span>
									{t("signsRemembered2", { complete, total })}
								</span>
								<strong>{percent}%</strong>
							</div>
							<progress value={complete} max={total || 1} aria-label={t("signsRemembered")} />
							<nav aria-label={t("lessonsInThisTopic")}>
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
														? t("completeCameraPracticeOnThe")
														: t("viewTheEarlierLessonsTo")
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
											{item.stage === "REVIEW" && <span className="study-lesson-tag review">{t("needsReview")}</span>}
											{item.stage === "LEARNING" && item.cameraStatus === "PASSED" && (
												<span className="study-lesson-tag camera-done">{t("practiced")}</span>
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
													? t("completeCameraPracticeForEvery")
													: t("viewAllLessonsOnThis")
												: undefined
										}
										className={`study-lesson study-practice-link ${practice ? "active" : ""}`}
										aria-current={practice ? "step" : undefined}
										onClick={() => {
											if (pageReadyForPractice) openPractice();
										}}
									>
										<Puzzle size={19} aria-hidden="true" />
										<span>{t("practice")}</span>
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
									clearPracticeSessionId(practiceSessionStorageKey(accountId, practiceScope, page));
									setResumeSessionId(undefined);
									setData(undefined);
									setPage(next);
									setMobileMenuOpen(false);
								}}
							/>
							<p className="study-note">
								{t("pageSigns", { page, pages: data.pages, total })}
								<br />
								{requiredForProgress
									? t("completeCameraPracticeReachTo", { points: scoreThresholdPoints })
									: t("viewThePreviousLessonTo")}
							</p>
						</div>
					</dialog>
				</div>
			)}
		</div>
	);
}

"use client";

import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	BookOpen,
	Camera,
	Check,
	CheckCircle2,
	GripVertical,
	Puzzle,
	RefreshCw,
	RotateCcw,
} from "lucide-react";
import dynamic from "next/dynamic";
import { type ComponentProps, useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import type { useAppAccount } from "../../../../components/app-session-guard";
import { SignVideo } from "../../../../components/ui/sign-video";
import {
	type CameraPolicy,
	getCameraPolicy,
} from "../../../../lib/camera-practice-api";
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

const CameraPracticePanel = dynamic(
	() => import("./camera-practice/camera-practice-panel").then((mod) => mod.CameraPracticePanel),
	{
		ssr: false,
		loading: () => <CameraPracticeLoading />,
	},
);
import type {
	StudyWord,
} from "./study-model";
import "./topic-study.css";
import { LearningStudyMessages } from "../../../../components/learning-study-messages";
import { useT } from "../../../../lib/i18n/client";
import { useStudyLabel } from "../../../../lib/i18n/study-label";
import { CameraPracticeLoading } from "./camera-practice/camera-practice-loading";

type RequestFn = ReturnType<typeof useAppAccount>["request"];
const RATE_LIMIT_COOLDOWN_MS = 2_000;
function makeSeedSalt() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`.slice(0, 32);
}
type PracticeView = "loading" | "unavailable" | "fatal_error" | "quiz" | "exhausted_finish" | "sentences" | "results";

const MAX_STAGE2_SENTENCES = 5;
const SENTENCE_OPTION_KEYS = ["A", "B", "C", "D"] as const;

type CompleteState =
	| { status: "idle" }
	| { status: "saving"; skipRemaining: boolean }
	| { status: "saved"; result: PracticeCompletionResult }
	| { status: "error"; error: PracticeErrorInfo; skipRemaining: boolean };

function VideoPracticeInner({
	topicId,
	accountId,
	page,
	pages,
	wordLookup,
	initialSessionId,
	initialSession,
	startSession,
	skipSentenceStage = false,
	storageScope,
	assignmentId,
	labels,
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
	initialSession?: PracticeSession;
	startSession?: (signal: AbortSignal, seedSalt?: string) => Promise<PracticeSession>;
	skipSentenceStage?: boolean;
	storageScope?: string;
	assignmentId?: string;
	labels?: {
		back?: string;
		done?: string;
		unavailableMessage?: string;
		note?: string;
	};
	request: RequestFn;
	back: () => void;
	skip: () => void;
	done: () => void;
	onUnavailable: () => void;
	onCompleted: (result: PracticeCompletionResult) => void;
}) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const effectiveScope = storageScope ?? topicId;
	const backLabel = labels?.back ?? t("backToLesson");
	const doneLabel = labels?.done ?? (page < pages ? t("continueLearning") : t("finishTopic"));
	const unavailableMessage =
		labels?.unavailableMessage ??
		t("youNeedAtLeast4");
	const practiceNote =
		labels?.note ??
		t("finishThePracticeToConfirm");
	const sessionKey = practiceSessionStorageKey(accountId, effectiveScope, page);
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
	const startSessionRef = useRef(startSession);
	startSessionRef.current = startSession;
	const initialSessionRef = useRef(initialSession);
	initialSessionRef.current = initialSession;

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
					false,
					assignmentId,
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
		[assignmentId, request],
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
				const result = await completePracticeSession(
					request,
					sessionId,
					{ skipRemaining, ...(assignmentId ? { assignmentId } : {}) },
					controller.signal,
				);
				if (controller.signal.aborted) return;
				clearPracticeSessionId(sessionKey);
				setCompleteState({ status: "saved", result });
				onCompletedRef.current(result);

				if (!skipSentenceStage) {
					let picked: SentenceUnitItem[] = [];
					let totalUnlocked = 0;
					try {
						const sentenceData = await fetchTopicSentences(request, topicId, controller.signal, assignmentId);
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
		[assignmentId, loadSentenceExercise, request, sessionKey, skipSentenceStage, startCooldown, topicId],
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
				topicId: effectiveScope,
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
		[accountId, effectiveScope, page, runComplete, sessionKey],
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
						: startSessionRef.current
							? await startSessionRef.current(controller.signal, mode.seedSalt)
							: await startPracticeSession(
									request,
									topicId,
									{
										page,
										review: true,
										...(mode.seedSalt ? { seedSalt: mode.seedSalt } : {}),
										...(assignmentId ? { assignmentId } : {}),
									},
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
		[applyLoadedSession, assignmentId, page, request, sessionKey, startCooldown, topicId],
	);

	useEffect(() => {
		if (initialSessionRef.current) {
			const seeded = initialSessionRef.current;
			initialSessionRef.current = undefined;
			applyLoadedSession(seeded);
			return;
		}
		if (initialSessionId) {
			void loadSession({ kind: "resume", sessionId: initialSessionId });
		} else {
			void loadSession({ kind: "start" });
		}
	}, [applyLoadedSession, initialSessionId, loadSession]);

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
				setSyncNotice(t("questionStateWasReSynced"));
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
		[applyLoadedSession, request, sessionKey, startCooldown, t],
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
			const nextVerdict = await submitPracticeAnswer(
				request,
				session.sessionId,
				assignmentId ? { ...payload, assignmentId } : payload,
				controller.signal,
			);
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
					{t("preparingThePractice")}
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
					{t("notEnoughContentToPractice")}
				</h1>
				<p>{unavailableMessage}</p>
				<div className="study-footer">
					<button type="button" className="study-button" onClick={back}>
						<ArrowLeft size={18} aria-hidden="true" />
						{backLabel}
					</button>
					<button type="button" className="study-button primary" onClick={skip}>
						{page < pages ? t("nextPage") : t("finish")}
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
								? t("practiceSessionExpired")
								: fatalError.kind === "completed"
									? t("practiceSessionCompleted")
									: fatalError.kind === "guest_expired"
										? t("trialSessionExpired")
										: t("couldnTOpenThePractice2")}
						</h1>
						<p>{label(fatalError.message)}</p>
						{cooldownSeconds > 0 && (
							<p className="study-note" role="status">
								{t("pleaseWaitSecondsThenTry2", { seconds: cooldownSeconds })}
							</p>
						)}
					</div>
				</div>
				<div className="study-footer">
					<button type="button" className="study-button" onClick={back}>
						<ArrowLeft size={18} aria-hidden="true" />
						{backLabel}
					</button>
					<div className="study-footer-group">
						{needsFresh && (
							<button type="button" className="study-button primary" onClick={startFreshSession}>
								<RefreshCw size={16} aria-hidden="true" />
								{t("createANewSession")}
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
								{cooldownSeconds > 0 ? t("tryAgainS", { seconds: cooldownSeconds }) : t("tryAgain")}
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
					{t("endOfPracticeRound")}
				</h1>
				<p role="status">
					{t("youVeReachedTheEnd")} <strong>{session.remaining}</strong> {t("questionSOutOfAttempts")}
				</p>
				<div className="study-footer study-finish-actions">
					<button type="button" className="study-button" onClick={back}>
						<ArrowLeft size={18} aria-hidden="true" />
						{backLabel}
					</button>
					<button
						type="button"
						className="study-button primary"
						onClick={() => void runComplete(session.sessionId, true)}
					>
						{t("saveResultSeeSummary")}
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
				assignmentId,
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
								{t("part22SignsIn")}
							</span>
						</div>
						<span>
							{t("sentence2", { current: sentenceIndex + 1, total: sentenceUnits.length })}
						</span>
					</div>

					<div className="study-prompt study-prompt-video-mode">
						<p>{t("watchTheRealSignerVideo")}</p>
						<h1 ref={headingRef} tabIndex={-1}>
							{activeUnit?.title ?? t("signsInSentences")}
						</h1>
						{sentenceLoading && (
							<p role="status" className="study-note">
								{t("loadingQuestionVideo")}
							</p>
						)}
						{sentenceExercise && (
							<div className="study-prompt-video">
								<SignVideo
									key={`sent-${sentenceExercise.exerciseId}`}
									src={sentenceExercise.videoUrl}
									label={t("video", { title: activeUnit?.title ?? t("signsInSentenceLower") })}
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
							{sentenceVerdict.correct ? t("correct") : t("notQuite2")}
							{sentenceVerdict.vietnameseMeaning ? t("meaning2", { meaning: sentenceVerdict.vietnameseMeaning }) : ""}
						</p>
					)}

					{sentenceError && (
						<div ref={errorRef} tabIndex={-1} className="study-inline-alert" role="alert">
							<AlertCircle size={20} aria-hidden="true" />
							<div>
								<p>{label(sentenceError.message)}</p>
								{pendingSentenceAnswer && sentenceError.retryable ? (
									<button
										type="button"
										className="study-button primary"
										disabled={sentenceSubmitting}
										onClick={() => void handleSubmitSentenceAnswer()}
										data-testid="practice-sentence-retry-btn"
									>
										<RefreshCw size={16} aria-hidden="true" />
										{t("tryAgain")}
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
											{t("tryAgain")}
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
							<h2>{t("chooseTheMeaningThatMatches")}</h2>
							<span>{t("other8", { count: sentenceExercise.options.length })}</span>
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
									{t("skipTheSentenceSection")}
								</button>
								<AppLink href={topicSentencesHref(topicId)} className="study-button study-button-subtle">
									{t("openSentenceList")}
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
										{sentenceSubmitting ? t("checking") : t("checkAnswer")}
										<Check size={18} aria-hidden="true" />
									</button>
								) : (
									<button
										type="button"
										className="study-button primary"
										onClick={handleNextSentence}
										data-testid="practice-sentence-next-btn"
									>
										{hasMoreSentences ? t("nextSentence") : t("seeSummary")}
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
					{t("finishPractice")}
				</h1>

				{saved ? (
					<p role="status">
						{session?.cameraRequired ? t("wordsQualifiedThisSession") : t("youAnsweredCorrectlyOnThe")}{" "}
						<strong>
							{saved.summary.score}/{saved.summary.total}
						</strong>{" "}
						{t("wordsPeriod")} {session?.cameraRequired
                ? t("aWordQualifiesWhenEvery")
                : t("aWordReachesTheRemembered")}
					</p>
				) : (
					<p role="status">
						{completeState.status === "saving"
							? t("finishingTheSessionAndSaving")
							: t("havenTReceivedTheSummary")}
					</p>
				)}

				{completeState.status === "saving" && (
					<p className="study-save-status" role="status">
						{t("savingYourPracticeResults")}
					</p>
				)}

				{completeState.status === "error" && (
					<div className="study-save-error" role="alert">
						<AlertCircle size={20} aria-hidden="true" />
						<div>
							<p>
								{completeState.error.code === "CAMERA_REQUIRED"
									? t("completeCameraPracticeForThe2")
									: label(completeState.error.message)}
							</p>
							{cooldownSeconds > 0 && (
								<p className="study-note" role="status">
									{t("pleaseWaitSecondsThenTry2", { seconds: cooldownSeconds })}
								</p>
							)}
							{completeState.error.code === "CAMERA_REQUIRED" ? (
								<button type="button" className="study-button primary" onClick={back}>
									<ArrowLeft size={16} aria-hidden="true" />
									{t("backToLesson2")}
								</button>
							) : completeState.error.kind === "expired" || completeState.error.kind === "not_found" ? (
								<button type="button" className="study-button primary" onClick={startFreshSession}>
									<RefreshCw size={16} aria-hidden="true" />
									{t("createANewSession")}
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
										{cooldownSeconds > 0 ? t("tryAgainS", { seconds: cooldownSeconds }) : t("trySavingAgain")}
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
								<h2>{t("justRememberedOther", { count: promoted.total })}</h2>
								<ul>
									{promoted.named.map((name) => (
										<li key={name}>{name}</li>
									))}
									{promoted.extraOffPage > 0 && <li>{t("otherFromThePreviousPage", { count: promoted.extraOffPage })}</li>}
								</ul>
							</div>
						)}
						{needsPractice && needsPractice.total > 0 && (
							<div className="study-result-group review" data-testid="practice-needs-review">
								<h2>{t("notPassedPracticeMoreOther", { count: needsPractice.total })}</h2>
								<ul>
									{needsPractice.named.map((name) => (
										<li key={name}>{name}</li>
									))}
									{needsPractice.extraOffPage > 0 && <li>{t("otherFromThePreviousPage", { count: needsPractice.extraOffPage })}</li>}
								</ul>
							</div>
						)}
						{due && due.total > 0 && (
							<div className="study-result-group review">
								<h2>{t("needsReviewOther", { count: due.total })}</h2>
								<ul>
									{due.named.map((name) => (
										<li key={name}>{name}</li>
									))}
									{due.extraOffPage > 0 && <li>{t("otherFromThePreviousPage", { count: due.extraOffPage })}</li>}
								</ul>
							</div>
						)}
						{promoted?.total === 0 && needsPractice?.total === 0 && due?.total === 0 && (
							<p className="study-note">{t("allWordsInThisRound")}</p>
						)}
						{sentenceTally.answered > 0 && (
							<div className="study-result-group promoted" data-testid="practice-sentence-summary">
								<h2>{t("signsInSentences")}</h2>
								<p>
									{t("correct2")} <strong>{sentenceTally.correct}/{sentenceTally.answered}</strong> {t("sentencesInThisPracticeSession")}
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
							{t("redo")}
						</button>
						{sentenceTotalAvailable > 0 && (
							<AppLink href={topicSentencesHref(topicId)} className="study-button study-button-subtle">
								{t("practiceMoreSentences")}
							</AppLink>
						)}
					</div>
					<button
						type="button"
						className="study-button primary"
						disabled={completeState.status === "saving"}
						onClick={done}
					>
						{doneLabel}
						<ArrowRight size={18} aria-hidden="true" />
					</button>
				</div>
			</section>
		);
	}

	if (!session || !question) {
		return null;
	}

  if (question.direction === "CAMERA" && question.locked) return <p role="status">{t("answerTheQuizToUnlock")}</p>;
  if (question.direction === "CAMERA") return (
    <SessionCameraPractice key={question.questionId} question={question} topicId={topicId}
      sessionId={session.sessionId} assignmentId={assignmentId} request={request}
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
		if (isWordToVideo) return t("theCorrectAnswerIsVideo", { letter: letter });
		return t("theCorrectAnswerIs", { label: question.options[idx].label, letter: letter });
	})();

	return (
		<>
			<section className="study-panel" data-testid="practice-question" data-direction={question.direction}>
				<div className="study-practice-heading">
					<div className="study-practice-tags">
						<span className="study-pill">
							<Puzzle size={15} aria-hidden="true" />
							{isWordToVideo ? t("practiceWordVideo") : t("practiceVideoMeaning")}
						</span>
						{isRetryQuestion && (
							<span className="study-retry-pill">
								{t("redoMissedQuestionAttempt", { attempt: question.attempts, max: MAX_PRACTICE_ATTEMPTS })}
							</span>
						)}
					</div>
					<span>
						{t("question", { current: Math.min(doneCount + 1, totalQuestions), total: totalQuestions })}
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
							<p>{t("chooseTheSignVideoThat")}</p>
							<h1 ref={headingRef} tabIndex={-1}>
								{question.prompt.label}
							</h1>
						</div>
						<h2 className="study-answer-title">{t("yourAnswerSlot")}</h2>
						<section
							aria-label={t("yourChosenAnswerVideo")}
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
										{t("selectedVideo", { letter: String.fromCharCode(65 + selectedVideoIndex) })}
									</strong>
									<div className="study-answer-video">
										<SignVideo
											key={`ans-${session.sessionId}-${question.questionId}-${selectedVideoOption.optionId}`}
											src={selectedVideoOption.videoUrl}
											poster={selectedVideoOption.posterUrl || undefined}
											label={t("yourAnswerVideo", { letter: String.fromCharCode(65 + selectedVideoIndex) })}
											maskAnswer={practiceVideoMask(selectedVideoOption)}
										/>
									</div>
									{!lockedSelection && <span>{t("chooseOrDragAnotherVideo")}</span>}
								</>
							) : (
								<button
									type="button"
									className="study-drop-empty"
									onClick={() => document.getElementById("study-choices")?.focus()}
								>
									<GripVertical size={28} aria-hidden="true" />
									<strong>{t("dragAndDropTheCorrect")}</strong>
									<span>{t("orSelectTheChooseButton")}</span>
								</button>
							)}
						</section>
					</>
				) : (
					<div className="study-prompt study-prompt-video-mode">
						<p>{t("watchTheSignVideoAnd")}</p>
						<h1 ref={headingRef} tabIndex={-1}>
							{t("whichWordIsSignedIn")}
						</h1>
						<div className="study-prompt-video">
							<SignVideo
								key={`prompt-${session.sessionId}-${question.questionId}`}
								src={question.prompt.videoUrl}
								poster={question.prompt.posterUrl || undefined}
								label={t("questionSignVideo")}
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
							? t("correctYouChoseTheRight")
							: isExhaustedVerdict
								? t("notQuiteYouVeUsed", { max: MAX_PRACTICE_ATTEMPTS, summary: correctAnswerSummary })
								: hasMoreInQueue
									? t("notQuiteAttemptYouCan", { attempt: verdict.attempts, max: MAX_PRACTICE_ATTEMPTS })
									: t("notQuiteAttemptWatchThe", { attempt: verdict.attempts, max: MAX_PRACTICE_ATTEMPTS })}
					</p>
				)}

				{answerError && (
					<div ref={errorRef} tabIndex={-1} className="study-inline-alert" role="alert" data-testid="practice-answer-error">
						<AlertCircle size={20} aria-hidden="true" />
						<div>
							<p>{label(answerError.message)}</p>
							{cooldownSeconds > 0 && (
								<p className="study-note" role="status">
									{t("pleaseWaitSecondsThenTry2", { seconds: cooldownSeconds })}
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
									{cooldownSeconds > 0 ? t("tryAgainS", { seconds: cooldownSeconds }) : t("tryAgain")}
								</button>
							)}
						</div>
					</div>
				)}
			</section>

			<section className="study-panel" id="study-choices" tabIndex={-1}>
				<div className="study-practice-heading">
					<h2>{isWordToVideo ? t("chooseOrDragTheCorrect") : t("chooseTheWordThatMatches")}</h2>
					<span>{t("other8", { count: question.options.length })}</span>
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
											{isCorrectOption ? t("correctAnswer") : ""}
										</span>
										<SignVideo
											src={option.videoUrl}
											poster={option.posterUrl || undefined}
											label={t("videoChoice", { letter: letter })}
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
											{t("dragToTheAnswerSlot")}
										</span>
										<button
											type="button"
											disabled={lockedSelection}
											aria-pressed={isSelected}
											className="study-pill"
											onClick={() => selectOption(option.optionId)}
										>
											{isSelected ? t("selected") : t("choose")}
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
										{isCorrectOption && <span className="study-correct-badge">{t("correctAnswer2")}</span>}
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
							{backLabel}
						</button>
						<button type="button" className="study-button study-button-subtle" onClick={skip}>
							{t("later")}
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
								{submittingAnswer ? t("checking") : t("checkAnswer")}
								<Check size={18} aria-hidden="true" />
							</button>
						) : verdict.correct ? (
							<button
								type="button"
								className="study-button primary"
								onClick={() => handleAdvanceAfterVerdict(false)}
							>
								{hasMoreInQueue
									? t("nextQuestion")
									: session.remaining > 0
										? t("seeResultsSkippingOtherThat", { count: session.remaining })
										: t("seeResults")}
								<ArrowRight size={18} aria-hidden="true" />
							</button>
						) : isExhaustedVerdict ? (
							<button
								type="button"
								className="study-button primary"
								onClick={() => handleAdvanceAfterVerdict(!hasMoreInQueue)}
							>
								{hasMoreInQueue ? t("skipThisQuestion") : t("skipSeeResults")}
								<ArrowRight size={18} aria-hidden="true" />
							</button>
						) : (
							<>
								{hasMoreInQueue ? (
									<button type="button" className="study-button" onClick={handleRequeue}>
										{t("moveToEndOfRound")}
									</button>
								) : (
									verdict.attempts >= 2 && (
										<button
											type="button"
											className="study-button"
											onClick={() => handleAdvanceAfterVerdict(true)}
										>
											{t("skipThisQuestion")}
										</button>
									)
								)}
								<button type="button" className="study-button primary" onClick={handleRetryNow}>
									{t("tryAgain")}
									<RotateCcw size={18} aria-hidden="true" />
								</button>
							</>
						)}
					</div>
				</footer>
				<p className="study-note">
					{practiceNote}
				</p>
			</section>
		</>
	);
}

function SessionCameraPractice({ question, topicId, sessionId, assignmentId, request, onLoaded, onSkip, onBack, onResync }: {
  question: CameraSessionQuestion; topicId: string; sessionId: string; assignmentId?: string; request: RequestFn;
  onLoaded: (session: PracticeSession) => void; onSkip: () => void; onBack: () => void; onResync: () => void;
}) {
  const t = useT("learningStudy");
  const _label = useStudyLabel();
  const [policy, setPolicy] = useState<CameraPolicy | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string>();
  const [saving, setSaving] = useState(false);
  const sampleRef = useRef<HTMLVideoElement>(null);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const refreshPolicy = useCallback(async () => {
    try { const value = await getCameraPolicy(request); if (active.current) { setPolicy(value); setError(""); } }
    catch { if (active.current) setError(t("couldnTLoadTheCamera")); }
  }, [request, t]);
  useEffect(() => { void refreshPolicy(); }, [refreshPolicy]);
  async function attach(attemptId: string) {
    if (saving) return;
    setPending(attemptId); setSaving(true); setError("");
    try {
      await submitPracticeCameraResult(request, sessionId, {
        questionId: question.questionId,
        attemptId,
        ...(assignmentId ? { assignmentId } : {}),
      });
      const fresh = await getPracticeSession(request, sessionId);
      if (active.current) { setPending(undefined); onLoaded(fresh); }
    } catch { if (active.current) setError(t("couldnTSaveTheCamera")); }
    finally { if (active.current) setSaving(false); }
  }
  return <section className="study-panel study-session-camera" aria-label={t("endOfLessonCameraPractice")} data-testid="practice-camera-item">
    <header className="study-session-camera-head">
      <div>
        <span className="study-pill">
          <Camera size={14} aria-hidden="true" />
          {question.required ? t("required") : t("optional")}
        </span>
        <h2>{t("cameraPractice2", { label: question.prompt.label })}</h2>
      </div>
      <p className="study-session-camera-sub">
        {question.required ? t("required") : t("optional")}{t("cameraRetryNote")}
      </p>
    </header>
    {question.lastCorrect === false && (
      <p className="study-sync-notice" role="status">
        {t("lastAttemptDidnTPass")}
      </p>
    )}
    {question.sample && (
      <div className="study-session-sample">
        <span className="study-media-tag">{t("sampleVideo3", { label: question.prompt.label })}</span>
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
          aria-label={t("sampleVideo4", { label: question.prompt.label })}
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
          {t("reloadCameraPolicy")}
        </button>
      </div>
    )}
    {policy && !saving && !pending && <CameraPracticePanel topicId={topicId} entryId={question.entryId} assignmentId={assignmentId}
      wordLabel={question.prompt.label} wordStage="LEARNING" cameraStatus="NONE" cameraExempt={question.cameraExempt}
      sampleVideoUrl={question.sample?.videoUrl} samplePosterUrl={question.sample?.posterUrl}
      signTemplate={question.signTemplate} policy={{ ...policy, requiredForProgress: question.required }} request={request}
      onAttemptConfirmed={(_, verdict) => { if (verdict.attemptId) void attach(verdict.attemptId); }}
      onReviewSample={() => { sampleRef.current?.scrollIntoView({ block: "center" }); sampleRef.current?.focus(); }} onPolicyStale={() => {
        void getPracticeSession(request, sessionId).then(onLoaded).catch(() => setError(t("reloadThePracticeSession")));
        void refreshPolicy();
      }} />}
    {saving && <p className="study-save-status" role="status">{t("savingCameraResult")}</p>}
    <footer className="study-footer study-session-camera-actions">
      <div className="study-footer-group">
        <button type="button" className="study-button" disabled={saving} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          {t("backToLesson2")}
        </button>
        {!question.required && (
          <button type="button" className="study-button study-button-subtle" disabled={saving || !!pending} onClick={onSkip}>
            {t("skipOptionalCamera")}
          </button>
        )}
      </div>
      <div className="study-footer-group">
        {error && (
          <button type="button" className="study-button" disabled={saving} onClick={onResync}>
            <RefreshCw size={16} aria-hidden="true" />
            {t("resyncPracticeSession")}
          </button>
        )}
        {pending && !saving && (
          <button type="button" className="study-button primary" onClick={() => void attach(pending)}>
            <RefreshCw size={16} aria-hidden="true" />
            {t("resendCameraResult")}
          </button>
        )}
      </div>
    </footer>
  </section>;
}

export default function VideoPractice(props: ComponentProps<typeof VideoPracticeInner>) {
	return (
		<LearningStudyMessages>
			<VideoPracticeInner {...props} />
		</LearningStudyMessages>
	);
}

"use client";

import {
	BookOpen,
	Eye,
	History,
	Info,
	LockKeyhole,
	MoreHorizontal,
	Play,
	RotateCcw,
	Smartphone,
	Users,
} from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../../components/app-link";
import { useAppAccount } from "../../../../../../components/app-session-guard";
import { Button } from "../../../../../../components/ui-app/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../../../../../../components/ui-app/dropdown-menu";
import { MaterialIcon } from "../../../../../../components/ui-app/material-icon";
import { learningHistoryHref, reviewPlaceholderRoute } from "../../../../../../lib/app-routes";
import { record } from "../../../../../../lib/auth-session";
import { usableDefinition } from "../../../../../../lib/learning-text";
import { notify } from "../../../../../../lib/notify";
import { LearningError, LearningPager, LearningRefresh } from "../../learn-controls";
import { decodeTopic, type Stage, topicPageUrl } from "../../learn-data";
import { LearningPhoto, WordPreview } from "../../learn-preview";
import { isObjectId, type LibraryEntry } from "../../library";
import { isLessonUnlocked, isWordSeen, readSeenIds, seenStorageKey, type StudyWord } from "../../study-model";
import TopicStudy from "../../topic-study";
import { useLearningPage } from "../../use-learning-page";

type TopicData = NonNullable<ReturnType<typeof decodeTopic>>;
type NextLesson = { id: string; number: number; word: string; page: number };

const PAGE_SIZE = 10;
const UNENROLLED_PREVIEW_COUNT = 4;
// Flip to true once /app/tu-dien/on-tap serves a real web review quiz instead of learning-redesign.tsx.
const WEB_REVIEW_QUIZ_READY = true;

const TOPIC_STAGE_LABELS: Record<Stage, string> = {
	ALL: "Tất cả",
	LEARNING: "Đang học",
	REMEMBERED: "Đã nhớ",
	REVIEW: "Cần ôn",
};

const STAGE_ORDER: readonly Stage[] = ["ALL", "LEARNING", "REMEMBERED", "REVIEW"];

function stageCount(summary: TopicData["summary"], item: Stage): number {
	if (item === "ALL") return summary.total;
	if (item === "LEARNING") return summary.learning;
	if (item === "REMEMBERED") return summary.remembered;
	return summary.review;
}

function isRowUnlocked(words: readonly StudyWord[], index: number, stage: Stage, page: number, seenIds: ReadonlySet<string>): boolean {
	const word = words[index];
	if (!word) return false;
	if (isWordSeen(word, seenIds)) return true;
	if (stage === "ALL") return isLessonUnlocked(words, index, seenIds);
	if (stage === "LEARNING") return page === 1 && words.slice(0, index).every((item) => isWordSeen(item, seenIds));
	return true;
}

function emptyCopy(stage: Stage): { title: string; body: string } {
	if (stage === "REVIEW") {
		return {
			title: "Chưa có từ nào cần ôn",
			body: "Khi có ký hiệu đến hạn ôn tập, danh sách sẽ xuất hiện tại đây.",
		};
	}
	if (stage === "LEARNING") {
		return {
			title: "Không còn từ đang học",
			body: "Bạn đã hoàn thành các bài học mới trong chủ đề này.",
		};
	}
	if (stage === "REMEMBERED") {
		return {
			title: "Chưa có từ nào được ghi nhớ",
			body: "Mở bài học và hoàn thành luyện tập để ghi nhớ ký hiệu đầu tiên.",
		};
	}
	return {
		title: "Chủ đề chưa có ký hiệu",
		body: "Chủ đề này hiện chưa có nội dung để học.",
	};
}

const SKELETON_KEYS = ["sk-1", "sk-2", "sk-3", "sk-4", "sk-5", "sk-6"] as const;

function WordListSkeleton({ rows = 6 }: { rows?: number }) {
	return (
		<div className="learn-word-list" aria-hidden="true" data-testid="learn-word-skeleton">
			{SKELETON_KEYS.slice(0, rows).map((key) => (
				<div className="learn-word-row learn-word-row-skeleton" key={key}>
					<span className="learn-word-thumb app-skeleton-line" />
					<div className="learn-word-body">
						<span className="app-skeleton-line app-skeleton-title" />
						<span className="app-skeleton-line app-skeleton-mid" />
					</div>
				</div>
			))}
		</div>
	);
}

function TopicWordRow({
	word,
	ordinal,
	enrolled,
	unlocked,
	showBadge,
	onOpen,
	onPreview,
}: {
	word: StudyWord;
	ordinal?: number;
	enrolled: boolean;
	unlocked: boolean;
	showBadge: boolean;
	onOpen: () => void;
	onPreview: () => void;
}) {
	const definition = usableDefinition(word.definition);
	const thumbSrc = word.posterPath ?? word.imagePaths[0];
	const locked = enrolled && !unlocked;

	return (
		<article className={`learn-word-row${locked ? " is-locked" : ""}`} data-testid="learn-word-row">
			<button
				type="button"
				className="learn-word-row-main"
				onClick={onOpen}
			>
				<LearningPhoto src={thumbSrc} word={word.word} className="learn-word-thumb" />
				<span className="learn-word-body">
					<span className="learn-word-title-line">
						{ordinal !== undefined && (
							<span className="learn-word-ordinal" aria-hidden="true">
								{String(ordinal).padStart(2, "0")}
							</span>
						)}
						<strong className="learn-word-title">{word.word}</strong>
					</span>
					{definition && <span className="learn-word-def">{definition}</span>}
					{(showBadge || locked || !enrolled) && (
						<span className="learn-word-meta">
							{showBadge && (
								<span className="learn-word-status" data-stage={word.stage}>
									{TOPIC_STAGE_LABELS[word.stage]}
								</span>
							)}
							{locked && (
								<span className="learn-word-lock">
									<LockKeyhole size={13} aria-hidden="true" />
									Mở sau bài trước
								</span>
							)}
							{!enrolled && <span className="learn-word-hint">Xem nhanh →</span>}
						</span>
					)}
				</span>
			</button>

			{enrolled && (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<button
							type="button"
							className="learn-word-row-menu"
							aria-label={`Tùy chọn cho ${word.word}`}
							title="Tùy chọn"
						>
							<MoreHorizontal size={18} aria-hidden="true" />
						</button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onSelect={onPreview}>
							<Eye size={16} aria-hidden="true" />
							Xem nhanh ký hiệu
						</DropdownMenuItem>
						<DropdownMenuItem asChild>
							<AppLink href={learningHistoryHref(word.id)}>
								<History size={16} aria-hidden="true" />
								Lịch sử từ này
							</AppLink>
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</article>
	);
}

function Topic({ id }: { id: string }) {
	const { id: accountId, request } = useAppAccount();
	const storageKey = seenStorageKey(accountId, id);
	const [seenIds, setSeenIds] = useState(() => readSeenIds(storageKey));
	useEffect(() => {
		const refreshSeen = () => setSeenIds(readSeenIds(storageKey));
		const onStorage = (event: StorageEvent) => {
			if (event.key === storageKey) refreshSeen();
		};
		refreshSeen();
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, [storageKey]);
	const router = useRouter();
	const [page, setPage] = useState(1);
	const [stage, setStage] = useState<Stage>("ALL");
	const [preview, setPreview] = useState<LibraryEntry>();
	const [saving, setSaving] = useState("");
	const [writeError, setWriteError] = useState("");
	const [cachedTopic, setCachedTopic] = useState<Pick<TopicData, "name" | "learners" | "enrolled" | "summary">>();
	const [nextLesson, setNextLesson] = useState<NextLesson>();
	const active = useRef<AbortController>(null);

	const { data, busy, failed, reload } = useLearningPage(
		topicPageUrl(id, page, stage),
		decodeTopic,
	);

	useEffect(() => () => active.current?.abort(), []);
	useEffect(() => {
		if (data && page > data.pages) setPage(data.pages);
	}, [data, page]);

	useEffect(() => {
		if (!data) return;
		setCachedTopic({
			name: data.name,
			learners: data.learners,
			enrolled: data.enrolled,
			summary: data.summary,
		});
		if (data.summary.learning === 0) {
			setNextLesson(undefined);
			return;
		}
		if (stage === "ALL") {
			const idx = data.items.findIndex((item) => !isWordSeen(item, seenIds));
			if (idx >= 0) {
				const found = data.items[idx];
				const number = (data.page - 1) * PAGE_SIZE + idx + 1;
				setNextLesson((prev) =>
					!prev || data.page === 1 || number <= prev.number
						? { id: found.id, number, word: found.word, page: data.page }
						: prev,
				);
			} else {
				setNextLesson((prev) => prev?.page === data.page ? undefined : prev);
			}
		}
	}, [data, seenIds, stage]);

	function filter(next: Stage) {
		setStage(next);
		setPage(1);
	}

	async function write(key: string, message: string, action: (signal: AbortSignal) => Promise<void>) {
		if (active.current) return;
		const controller = new AbortController();
		active.current = controller;
		setSaving(key);
		setWriteError("");
		try {
			await action(controller.signal);
		} catch {
			if (!controller.signal.aborted) {
				setWriteError(message);
				notify.error(message);
			}
		} finally {
			if (!controller.signal.aborted) {
				active.current = null;
				setSaving("");
			}
		}
	}

	function start() {
		void write("start", "Chưa mở được bài học. Hãy thử lại.", async (signal) => {
			if (!topicMeta?.enrolled) {
				await request(`/api/v1/learning/topics/${id}/start`, record, { method: "POST", signal });
			}
			if (!signal.aborted) router.push(`/app/tu-dien/dang-hoc?topic=${id}`);
		});
	}

	function openStudyWord(word: StudyWord) {
		const params = new URLSearchParams({ topic: id, word: word.id });
		const studyPage = stage === "ALL" ? data?.page : word.studyPage;
		if (!studyPage) {
			setPreview(word);
			return;
		}
		params.set("page", String(studyPage));
		router.push(`/app/tu-dien/dang-hoc?${params.toString()}`);
	}

	const topicMeta = data ?? cachedTopic;
	const enrolled = topicMeta?.enrolled === true;
	const summary = topicMeta?.summary;
	const disabled = busy || !!saving;
	const percent = summary && summary.total > 0 ? Math.round((summary.remembered / summary.total) * 100) : 0;

	const showQuizCta = WEB_REVIEW_QUIZ_READY && enrolled && (summary?.review ?? 0) > 0;
	const primaryCtaLabel = (() => {
		if (saving === "start") return "Đang mở…";
		if (!enrolled) return "Bắt đầu học";
		if (showQuizCta && summary) return `Ôn ${summary.review} từ đến hạn`;
		if (nextLesson) return `Học tiếp: Bài ${nextLesson.number} – ${nextLesson.word}`;
		if ((summary?.learning ?? 0) > 0) return "Tiếp tục học";
		return "Xem lại bài học";
	})();

	const offset = ((data?.page ?? page) - 1) * PAGE_SIZE;

	return (
		<div className="app-learning-hub learn-topic" data-testid="learn-topic">
			<LearningRefresh title={topicMeta?.name ?? "Chủ đề ký hiệu"} refresh={reload} busy={disabled} toolbar={false} />

			{writeError && (
				<p className="hub-error learn-topic-alert" role="alert">
					{writeError}
				</p>
			)}

			{!topicMeta && busy && (
				<div className="learn-topic-loading" role="status" aria-label="Đang tải chủ đề">
					<div className="learn-topic-sticky-skeleton">
						<span className="app-skeleton-line app-skeleton-title" />
						<span className="app-skeleton-line app-skeleton-mid" />
					</div>
					<WordListSkeleton rows={6} />
				</div>
			)}

			{failed && !topicMeta && (
				<div className="learn-topic-error-state">
					<LearningError message="Chưa tải được chủ đề. Hãy kiểm tra mạng và thử lại." retry={reload} />
				</div>
			)}

			{topicMeta && !enrolled && data && (
				<div className="learn-topic-unenrolled" data-testid="learn-topic-unenrolled">
					<section className="learn-topic-intro-card" aria-label="Giới thiệu chủ đề">
						{!!data.items.length && (
							<LearningPhoto
								src={data.items[0].posterPath ?? data.items[0].imagePaths[0]}
								word={data.name}
								className="learn-topic-intro-media"
							/>
						)}
						<div className="learn-topic-intro-body">
							<h2>{data.name}</h2>
							<p className="learn-topic-intro-stats">
								<span>
									<BookOpen size={15} aria-hidden="true" />
									{data.summary.total} ký hiệu
								</span>
								<span>
									<Users size={15} aria-hidden="true" />
									{data.learners} người đã tham gia
								</span>
							</p>
							<p className="learn-topic-intro-desc">
								Học từng ký hiệu qua video mẫu và luyện tập nhận biết theo nhịp của bạn.
							</p>
							<Button
								className="learn-action learn-topic-cta"
								disabled={disabled || data.summary.total === 0}
								onClick={start}
							>
								<Play size={17} aria-hidden="true" />
								{saving === "start" ? "Đang mở…" : "Bắt đầu học"}
							</Button>
						</div>
					</section>

					{data.items.length === 0 ? (
						<div className="lib-empty learn-topic-empty" role="status">
							<MaterialIcon name="auto_stories_rounded" className="size-12" />
							<h3>Chủ đề chưa có ký hiệu</h3>
							<p>Chủ đề này hiện chưa có nội dung để học.</p>
						</div>
					) : (
						<section className="learn-topic-preview-section" aria-label="Xem trước ký hiệu trong chủ đề">
							<div className="learn-topic-preview-head">
								<h3>Xem trước ký hiệu</h3>
								<span>
									Hiển thị {Math.min(UNENROLLED_PREVIEW_COUNT, data.items.length)} / {data.summary.total} từ
								</span>
							</div>
							<div className="learn-word-list">
								{data.items.slice(0, UNENROLLED_PREVIEW_COUNT).map((word, index) => (
									<TopicWordRow
										key={word.id}
										word={word}
										ordinal={index + 1}
										enrolled={false}
										unlocked={false}
										showBadge={false}
										onOpen={() => setPreview(word)}
										onPreview={() => setPreview(word)}
									/>
								))}
							</div>
							{data.summary.total > UNENROLLED_PREVIEW_COUNT && (
								<p className="learn-topic-preview-note">
									Bấm “Bắt đầu học” để mở toàn bộ {data.summary.total} ký hiệu và lưu tiến độ học tập.
								</p>
							)}
						</section>
					)}
				</div>
			)}

			{topicMeta && enrolled && summary && (
				<>
					<header className="learn-topic-sticky" data-testid="learn-topic-sticky">
						<div className="learn-topic-head">
							<div className="learn-topic-head-info">
								<div className="learn-topic-title-row">
									<h2>{topicMeta.name}</h2>
									<span className="learn-topic-progress-text">
										<strong>
											{summary.remembered}/{summary.total}
										</strong>{" "}
										đã nhớ · {percent}%
									</span>
								</div>
								<progress
									className="learn-topic-progress"
									value={summary.remembered}
									max={summary.total || 1}
									aria-label={`Đã nhớ ${summary.remembered} trên ${summary.total} ký hiệu`}
								/>
							</div>

							{showQuizCta ? (
								<Button className="learn-action learn-topic-cta" asChild>
									<AppLink href={`${reviewPlaceholderRoute.next}?topic=${id}`}>
										<RotateCcw size={16} aria-hidden="true" />
										<span className="learn-topic-cta-label">{primaryCtaLabel}</span>
									</AppLink>
								</Button>
							) : (
								<Button
									className="learn-action learn-topic-cta"
									disabled={disabled || summary.total === 0}
									title={primaryCtaLabel}
									onClick={start}
								>
									<Play size={16} aria-hidden="true" />
									<span className="learn-topic-cta-label">{primaryCtaLabel}</span>
								</Button>
							)}
						</div>

						<fieldset className="learn-segmented" disabled={disabled} data-testid="learn-segmented">
							<legend className="sr-only">Lọc từ theo trạng thái ghi nhớ</legend>
							{STAGE_ORDER.map((item) => (
								<button
									key={item}
									type="button"
									className="learn-seg-btn"
									aria-pressed={stage === item}
									onClick={() => filter(item)}
								>
									<span>{TOPIC_STAGE_LABELS[item]}</span>
									<span className="learn-seg-count">{stageCount(summary, item)}</span>
								</button>
							))}
						</fieldset>

						{busy && <div className="lib-progress learn-topic-bar" role="progressbar" aria-label="Đang tải danh sách từ" />}
					</header>

					{failed && (
						<div className="learn-topic-error-state">
							<LearningError message="Chưa tải được danh sách từ. Hãy thử lại." retry={reload} />
						</div>
					)}

					{stage === "REVIEW" && summary.review > 0 && (
						<section className="learn-review-notice" aria-label="Thông tin ôn tập" data-testid="learn-review-notice">
							<div className="learn-review-notice-icon" aria-hidden="true">
								{WEB_REVIEW_QUIZ_READY ? <Info size={20} /> : <Smartphone size={20} />}
							</div>
							<div className="learn-review-notice-body">
								<h3>
									{summary.review} từ cần ôn tập
								</h3>
								{WEB_REVIEW_QUIZ_READY ? (
									<>
										<p>Xem ký hiệu, tự nhớ nghĩa và kiểm tra lại để cập nhật lịch ôn.</p>
										<Button className="learn-action" asChild>
											<AppLink href={`${reviewPlaceholderRoute.next}?topic=${id}`}>Bắt đầu quiz ôn tập</AppLink>
										</Button>
									</>
								) : (
									<p>
										Bài kiểm tra ôn tập trên web đang được hoàn thiện. Bạn có thể mở ứng dụng SignVoice trên Android để ôn
										các từ đến hạn, hoặc bấm từng từ bên dưới để xem lại ký hiệu.
									</p>
								)}
							</div>
						</section>
					)}

					{busy && !data && <WordListSkeleton rows={6} />}

					{data && data.items.length === 0 && !busy && (
						<div className="lib-empty learn-topic-empty" role="status" data-testid="learn-topic-empty">
							<MaterialIcon name="check_circle_rounded" className="size-12" />
							<h3>{emptyCopy(stage).title}</h3>
							<p>{emptyCopy(stage).body}</p>
							{stage !== "ALL" && (
								<Button variant="outline" className="learn-empty-action" onClick={() => filter("ALL")}>
									Xem tất cả từ
								</Button>
							)}
						</div>
					)}

					{data && data.items.length > 0 && (
						<>
							<div className="learn-word-list" data-testid="learn-word-list" data-loading={busy || undefined}>
								{data.items.map((word, index) => {
									const unlocked = isRowUnlocked(data.items, index, stage, data.page, seenIds);
									return (
										<TopicWordRow
											key={word.id}
											word={word}
											ordinal={stage === "ALL" ? offset + index + 1 : undefined}
											enrolled
											unlocked={unlocked}
											showBadge={stage === "ALL"}
											onOpen={() => (unlocked ? openStudyWord(word) : setPreview(word))}
											onPreview={() => setPreview(word)}
										/>
									);
								})}
							</div>
							<LearningPager page={data.page} pages={data.pages} busy={disabled} change={setPage} />
						</>
					)}
				</>
			)}

			<WordPreview word={preview} close={() => setPreview(undefined)} />
		</div>
	);
}

export default function TopicPage() {
	const params = useParams<{ id: string }>();
	const study = useSearchParams().get("study") === "1";
	if (!isObjectId(params.id) || params.id.length !== 24) {
		return (
			<div className="lib-empty" role="alert">
				<h1>Không tìm thấy chủ đề</h1>
			</div>
		);
	}
	const id = params.id.toLowerCase();
	if (study) return <TopicStudy key={id} id={id} />;
	return <Topic key={id} id={id} />;
}

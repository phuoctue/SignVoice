"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

import {
	BookOpen,
	ChevronLeft,
	ChevronRight,
	Flame,
	RefreshCw,
	Search,
	Users,
	X,
} from "lucide-react";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { ListSkeleton } from "../../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { AdminBadge, ModalDialog } from "../admin-ui";
import type { LearningAdminClient } from "./learning-admin-api";
import { notify } from "../../../../../lib/notify";
import {
	StudentResetPanel,
	StudentTopicControls,
	StudentEnrollmentPicker,
	type ResetTarget,
	type StudentAction,
} from "./student-progress-controls";
import {
	formatNumber,
	formatTopicStatusLabel,
	formatVietnameseDateTime,
	LEARNING_LEARNERS_DEFAULT_LIMIT,
	type LearningAdminLearner,
	type LearningLearnerDetail,
	type LearningLearnerListPage,
	learnerAvatarInitial,
	learnerAvatarTone,
	mapLearningAdminError,
	toPercentValue,
} from "./learning-admin-data";

function LearnerDetailDrawer({
	learner,
	client,
	onClose,
	canManage,
	onChanged,
}: {
	learner: LearningAdminLearner | null;
	client: LearningAdminClient;
	onClose: () => void;
	canManage: boolean;
	onChanged: () => Promise<void>;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const [detail, setDetail] = useState<LearningLearnerDetail | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const closeBtnRef = useRef<HTMLButtonElement | null>(null);
	const abortRef = useRef<AbortController | null>(null);
	const revealAbortRef = useRef<AbortController | null>(null);
	const [revealedEmail, setRevealedEmail] = useState<{userId: string; email: string | null} | null>(null);
	const [revealing, setRevealing] = useState(false);
	const [revealError, setRevealError] = useState(false);
	const [resetTarget, setResetTarget] = useState<ResetTarget | null>(null);
	const [busy, setBusy] = useState(false);
	const busyRef = useRef(false);
	const [feedback, setFeedback] = useState<{
		message: string;
		error: boolean;
	} | null>(null);
	const [backupId, setBackupId] = useState<string | null>(null);
	const resetTrigger = useRef<HTMLElement | null>(null);
	const closeReset = () => {
		setResetTarget(null);
		requestAnimationFrame(() => {
			if (resetTrigger.current?.isConnected) resetTrigger.current.focus();
			else closeBtnRef.current?.focus();
		});
	};
	const showReset = (target: ResetTarget) => {
		setFeedback(null);
		resetTrigger.current =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		setResetTarget(target);
	};

	const loadDetail = useCallback(
		async (userId: string) => {
			abortRef.current?.abort();
			const controller = new AbortController();
			abortRef.current = controller;
			setLoading(true);
			setError(null);
			try {
				const result = await client.getLearnerDetail(userId, controller.signal);
				if (!controller.signal.aborted) setDetail(result);
			} catch (err) {
				if (!controller.signal.aborted) {
					setError(
						mapLearningAdminError(
							err,
							adminT("couldnTLoadDetailedLearnerProgress"),
						),
					);
				}
			} finally {
				if (!controller.signal.aborted) setLoading(false);
			}
		},
		[client, adminT],
	);

	useEffect(() => {
		setDetail(null);
		setRevealedEmail(null);
		setRevealing(false);
		setRevealError(false);
		if (!learner) {
			setDetail(null);
			setError(null);
			return;
		}
		void loadDetail(learner.userId);
		return () => {
			abortRef.current?.abort();
			revealAbortRef.current?.abort();
		};
	}, [learner, loadDetail]);

	const revealEmail = async () => {
		if (!learner || revealAbortRef.current && !revealAbortRef.current.signal.aborted) return;
		const controller = new AbortController();
		revealAbortRef.current = controller;
		setRevealing(true);
		setRevealError(false);
		try {
			const email = await client.revealLearnerEmail(learner.userId, controller.signal);
			if (!controller.signal.aborted) setRevealedEmail({userId: learner.userId, email});
		} catch {
			if (!controller.signal.aborted) setRevealError(true);
		} finally {
			if (!controller.signal.aborted) setRevealing(false);
			controller.abort();
		}
	};

	const action: StudentAction = async (work, message) => {
		if (busyRef.current || !learner || !canManage) return false;
		busyRef.current = true;
		setBusy(true);
		setFeedback(null);
		try {
			await work();
			setFeedback({ message, error: false });
			notify.success(message);
			await Promise.all([loadDetail(learner.userId), onChanged()]);
			requestAnimationFrame(() => {
				if (document.activeElement === document.body)
					closeBtnRef.current?.focus();
			});
			return true;
		} catch (err) {
			const message = mapLearningAdminError(
				err,
				adminT("couldnTSaveProgressChangesTryAgain"),
			);
			setFeedback({ message, error: true });
			notify.error(message);
			return false;
		} finally {
			busyRef.current = false;
			setBusy(false);
		}
	};

	if (!learner) return null;

	const activeLearner = detail?.learner.userId === learner.userId ? detail.learner : learner;
	const emailRevealed = revealedEmail?.userId === learner.userId;
	const tone = learnerAvatarTone(activeLearner.displayName);
	const initial = learnerAvatarInitial(activeLearner.displayName);

	return (
		<ModalDialog
			open
			onClose={resetTarget ? closeReset : onClose}
			canClose={!busy}
			ariaLabel={
				resetTarget
					? adminT("confirmLearnerRestart")
					: adminT("learningProgressForValue", { v0: String(activeLearner.displayName) })
			}
			testId="learning-learner-drawer"
			panelClassName="la-drawer qt-page"
			initialFocusRef={closeBtnRef}
		>
			{feedback && (
				<div
					className={`la-student-feedback${feedback.error ? " qt-error-msg" : ""}`}
					role={feedback.error ? "alert" : "status"}
				>
					{feedback.message}
				</div>
			)}
			{resetTarget ? (
				<StudentResetPanel
					email={activeLearner.email}
					target={resetTarget}
					busy={busy}
					onCancel={closeReset}
					onSubmit={(confirmEmail, includeRewards) =>
						void action(async () => {
							const result = await client.student.reset(learner.userId, {
								scope: resetTarget.topicId ? "TOPIC" : "ALL",
								topicId: resetTarget.topicId,
								includeRewards,
								confirmEmail,
							});
							setBackupId(result.backupId);
							closeReset();
						}, adminT("progressResetABackupIsKeptFor30"))
					}
				/>
			) : (
				<>
					<div className="la-drawer-head">
						<div className="la-learner-identity">
							<span
								className={`la-avatar la-avatar-lg la-avatar-${tone}`}
								aria-hidden="true"
							>
								{initial}
							</span>
							<div className="la-learner-text">
								<h2>{activeLearner.displayName}</h2>
								<span className="la-learner-email" style={{whiteSpace: "normal", overflowWrap: "anywhere"}}>
									<span role="status">{(emailRevealed ? revealedEmail.email : activeLearner.email) ?? adminT("noEmailProvided")}</span>
								</span>
								{activeLearner.emailMasked && !emailRevealed && (
									<button type="button" className="qt-btn qt-btn-outline min-h-11" style={{whiteSpace: "normal"}} disabled={revealing}
										onClick={() => void revealEmail()}>
										{adminT(revealing ? "revealingLearnerEmail" : "revealLearnerEmail")}
									</button>
								)}
								{revealError && <span role="alert">{adminT("revealLearnerEmailFailed")}</span>}
							</div>
						</div>
						<button
							ref={closeBtnRef}
							type="button"
							className="qt-icon-btn"
							aria-label={adminT("closeLearnerDetails")}
							data-testid="learning-drawer-close"
							disabled={busy}
							onClick={onClose}
						>
							<X size={20} aria-hidden="true" />
						</button>
					</div>
					{canManage && (
						<>
							<details className="la-student-menu">
								<summary>{adminT("learnerActions")}</summary>
								<button
									className="qt-btn qt-btn-danger"
									type="button"
									disabled={busy}
									onClick={() => showReset({})}
								>
									{adminT("startOver")}</button>
							</details>
							<StudentEnrollmentPicker
								client={client}
								userId={learner.userId}
								busy={busy}
								action={action}
							/>
							{backupId && (
								<div className="la-student-form">
									<p>
										{adminT("backupId")}{" "}
										<code className="la-student-backup-id">{backupId}</code> {" "}{adminT("30DaysRestoreOnlyIfNoNewProgress")}</p>
									<button
										className="qt-btn qt-btn-outline"
										type="button"
										disabled={busy}
										onClick={() =>
											void action(async () => {
												await client.student.restore(learner.userId, backupId);
												setBackupId(null);
											}, adminT("progressRestoredFromBackup"))
										}
									>
										{adminT("restoreTheBackupJustCreated")}</button>
								</div>
							)}
						</>
					)}
					{error && detail && <p role="alert">{adminLabel(error)}</p>}

					<section className="la-drawer-summary" aria-label={adminT("learnerSummary")}>
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">{adminT("wordsRemembered")}</span>
							<span className="la-drawer-stat-val">
								{formatNumber(activeLearner.wordsRemembered)}
							</span>
						</div>
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">{adminT("dayStreak")}</span>
							<span className="la-drawer-stat-val">
								{formatNumber(activeLearner.streak)} {" "}{adminT("days")}</span>
						</div>
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">{adminT("topicsCompleted")}</span>
							<span className="la-drawer-stat-val">
								{formatNumber(activeLearner.topicsCompleted)}
							</span>
						</div>
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">{adminT("latestActivity")}</span>
							<span className="la-drawer-stat-val">
								{adminLabel(formatVietnameseDateTime(activeLearner.lastActiveAt))}
							</span>
						</div>
					</section>

					<div className="flex flex-col gap-3">
						<h3 className="la-drawer-section-title">{adminT("progressByTopic")}</h3>

						{loading && !detail ? (
							<ListSkeleton
								variant="rows"
								count={3}
								label={adminT("loadingTopicProgress")}
							/>
						) : error && !detail ? (
							<div
								className="qt-error-card"
								data-testid="learning-drawer-error"
							>
								<div className="qt-error-msg" role="alert">
									<MaterialIcon
										name="info_outline"
										className="size-5 shrink-0"
									/>
									<span>{adminLabel(error)}</span>
								</div>
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm"
									onClick={() => void loadDetail(learner.userId)}
								>
									<RefreshCw size={15} aria-hidden="true" />
									<span>{adminT("tryAgain")}</span>
								</button>
							</div>
						) : !detail || detail.topics.length === 0 ? (
							<div className="qt-empty-box" data-testid="learning-drawer-empty">
								<BookOpen
									size={28}
									className="qt-empty-icon"
									aria-hidden="true"
								/>
								<h3>{adminT("noTopicProgressYet")}</h3>
								<p>{adminT("thisLearnerHasnTRecordedAnyTopicLearning")}</p>
							</div>
						) : (
							<div
								className="la-drawer-topics"
								data-testid="learning-drawer-topics"
							>
								{detail.topics.map((topic) => {
									const pct = toPercentValue(topic.progress);
									return (
										<div
											key={topic.topicId}
											className="la-drawer-topic-card"
											data-testid={`learning-drawer-topic-${topic.topicId}`}
										>
											<div className="la-drawer-topic-top">
												<span className="la-drawer-topic-title">
													<span lang="vi">{topic.title}</span>
												</span>
												<AdminBadge
													variant={
														topic.completed
															? "green"
															: topic.status === "HIDDEN"
																? "amber"
																: "blue"
													}
												>
													{topic.completed
														? adminT("complete")
														: topic.status === "HIDDEN"
															? formatTopicStatusLabel(topic.status)
															: `${pct}%`}
												</AdminBadge>
											</div>

											<div
												className="la-bar-track"
												role="progressbar"
												aria-label={adminT("progressForValue", { v0: String(topic.title) })}
												aria-valuenow={pct}
												aria-valuemin={0}
												aria-valuemax={100}
											>
												<div
													className={`la-bar-fill${topic.completed || pct >= 100 ? " la-bar-fill-done" : ""}`}
													style={{ width: `${pct}%` }}
												/>
											</div>

											<div className="la-drawer-topic-breakdown">
												<span>
													{adminT("remembered667")}{" "}{formatNumber(topic.remembered)}/
													{formatNumber(topic.wordCount)} {" "}{adminT("words668")}</span>
												<span>{adminT("learning669")}{" "}{formatNumber(topic.learning)}</span>
												<span>{adminT("review")}{" "}{formatNumber(topic.review)}</span>
												<span>
													{adminT("cameraPassed")}{" "}{formatNumber(topic.cameraPassed)}
												</span>
											</div>
											<StudentTopicControls
												client={client}
												userId={learner.userId}
												topic={topic}
												busy={busy}
												canManage={canManage}
												action={action}
												onReset={showReset}
											/>
										</div>
									);
								})}
							</div>
						)}
					</div>
				</>
			)}
		</ModalDialog>
	);
}

export function LearnersTab({
	client,
	refreshSignal,
	canManage = false,
	canSearchEmail = false,
}: {
	client: LearningAdminClient;
	canManage?: boolean;
	canSearchEmail?: boolean;
	refreshSignal: number;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);

	const [data, setData] = useState<LearningLearnerListPage | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [selectedLearner, setSelectedLearner] =
		useState<LearningAdminLearner | null>(null);

	const abortRef = useRef<AbortController | null>(null);
	const versionRef = useRef(0);
	const searchId = useId();

	const loadLearners = useCallback(async () => {
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		const version = ++versionRef.current;

		setLoading(true);
		setError(null);
		try {
			const result = await client.listLearners(
				{
					search,
					page,
					limit: LEARNING_LEARNERS_DEFAULT_LIMIT,
				},
				controller.signal,
			);
			if (controller.signal.aborted || version !== versionRef.current) return;
			setData(result);
		} catch (err) {
			if (controller.signal.aborted || version !== versionRef.current) return;
			setError(
				mapLearningAdminError(
					err,
					adminT("couldnTLoadLearnersTryAgain"),
				),
			);
		} finally {
			if (!controller.signal.aborted && version === versionRef.current) {
				setLoading(false);
			}
		}
	}, [client, search, page, adminT]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshSignal triggers reload when parent clicks Refresh.
	useEffect(() => {
		void loadLearners();
		return () => {
			abortRef.current?.abort();
		};
	}, [loadLearners, refreshSignal]);

	function handleSearchSubmit(event: FormEvent) {
		event.preventDefault();
		setPage(1);
		setSearch(searchInput.trim());
	}

	const items = data?.items ?? [];
	const total = data?.total ?? 0;
	const totalPages = data?.pages ?? 1;
	const rangeStart =
		total === 0 ? 0 : (page - 1) * LEARNING_LEARNERS_DEFAULT_LIMIT + 1;
	const rangeEnd = Math.min(total, page * LEARNING_LEARNERS_DEFAULT_LIMIT);

	return (
		<div className="flex flex-col gap-4" data-testid="learning-learners-panel">
			<div className="la-toolbar">
				<search className="la-toolbar-search" aria-label={adminT("searchLearners")}>
					<form className="qt-search-form" onSubmit={handleSearchSubmit}>
						<Search
							size={18}
							className="shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<label htmlFor={searchId} className="sr-only">
							{adminT(canSearchEmail ? "searchLearnersByNameOrEmail" : "searchLearnersByNameOnly")}</label>
						<input
							id={searchId}
							type="search"
							className="qt-search-input"
							placeholder={adminT(canSearchEmail ? "searchLearnersByNameOrEmail675" : "searchLearnersByNameOnly")}
							value={searchInput}
							maxLength={100}
							data-testid="learning-learners-search"
							onChange={(event) => setSearchInput(event.currentTarget.value)}
						/>
						{searchInput.length > 0 && (
							<button
								type="button"
								className="qt-search-btn"
								aria-label={adminT("clearSearch")}
								onClick={() => {
									setSearchInput("");
									setSearch("");
									setPage(1);
								}}
							>
								<X size={16} aria-hidden="true" />
							</button>
						)}
						<button
							type="submit"
							className="qt-btn qt-btn-outline qt-btn-sm"
							data-testid="learning-learners-search-submit"
						>
							{adminT("search273")}</button>
					</form>
				</search>

				{data && (
					<div className="la-toolbar-right">
						<AdminBadge variant="neutral">
							{formatNumber(total)} {" "}{adminT("learners676")}</AdminBadge>
					</div>
				)}
			</div>

			{loading && !data ? (
				<ListSkeleton
					variant="rows"
					count={5}
					label={adminT("loadingLearners")}
				/>
			) : error && !data ? (
				<div className="qt-error-card" data-testid="learning-learners-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5 shrink-0" />
						<span>{adminLabel(error)}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void loadLearners()}
					>
						<RefreshCw size={15} aria-hidden="true" />
						<span>{adminT("tryAgain")}</span>
					</button>
				</div>
			) : items.length === 0 ? (
				<div className="qt-empty-box" data-testid="learning-learners-empty">
					<Users size={32} className="qt-empty-icon" aria-hidden="true" />
					<h3>{adminT("noLearnersFound")}</h3>
					<p>
						{search
							? adminT(canSearchEmail ? "noLearnersMatchTheNameOrEmailYou" : "noLearnersMatchNameOnly")
							: adminT("noLearnersHaveEnrolledInLearningTopicsYet")}
					</p>
					{search && (
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm mt-2"
							onClick={() => {
								setSearchInput("");
								setSearch("");
								setPage(1);
							}}
						>
							{adminT("clearSearch681")}</button>
					)}
				</div>
			) : (
				<>
					{loading && (
						<div className="qt-progress-slot">
							<div
								className="qt-progress"
								role="progressbar"
								aria-label={adminT("updatingLearners")}
							/>
						</div>
					)}

					{/* Desktop table */}
					<div className="qt-table-card la-desktop-only">
						<div className="qt-table-scroll">
							<table className="qt-table" data-testid="learning-learners-table">
								<thead>
									<tr>
										<th>{adminT("learners")}</th>
										<th className="qt-col-right">{adminT("wordsRemembered")}</th>
										<th>{adminT("dayStreak")}</th>
										<th className="qt-col-right">{adminT("topicsCompleted")}</th>
										<th>{adminT("latestActivity")}</th>
										<th className="qt-col-right">{adminT("details")}</th>
									</tr>
								</thead>
								<tbody>
									{items.map((learner) => {
										const tone = learnerAvatarTone(learner.displayName);
										const initial = learnerAvatarInitial(learner.displayName);
										return (
											<tr
												key={learner.userId}
												data-testid={`learning-learner-row-${learner.userId}`}
											>
												<td>
													<div className="la-learner-identity">
														<span
															className={`la-avatar la-avatar-${tone}`}
															aria-hidden="true"
														>
															{initial}
														</span>
														<div className="la-learner-text">
															<span className="la-learner-name">
																{learner.displayName}
															</span>
															<span className="la-learner-email">
																{learner.email ?? adminT("noEmailProvided")}
															</span>
														</div>
													</div>
												</td>
												<td className="qt-col-right la-num-cell">
													{formatNumber(learner.wordsRemembered)}
												</td>
												<td>
													<span
														className={`la-streak-pill${learner.streak === 0 ? " la-streak-pill-zero" : ""}`}
													>
														<Flame size={14} aria-hidden="true" />
														<span>{formatNumber(learner.streak)} {" "}{adminT("days")}</span>
													</span>
												</td>
												<td className="qt-col-right la-num-cell">
													{formatNumber(learner.topicsCompleted)}
												</td>
												<td className="qt-cell-muted">
													{adminLabel(formatVietnameseDateTime(learner.lastActiveAt))}
												</td>
												<td className="qt-col-right">
													<button
														type="button"
														className="qt-btn qt-btn-outline qt-btn-sm"
														data-testid={`learner-detail-btn-${learner.userId}`}
														onClick={() => setSelectedLearner(learner)}
													>
														<span>{adminT("viewProgress")}</span>
													</button>
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					</div>

					{/* Mobile cards (390px-safe, zero horizontal scroll) */}
					<div className="la-mobile-only" data-testid="learning-learners-cards">
						{items.map((learner) => {
							const tone = learnerAvatarTone(learner.displayName);
							const initial = learnerAvatarInitial(learner.displayName);
							return (
								<article
									key={learner.userId}
									className="la-card"
									data-testid={`learning-learner-card-${learner.userId}`}
								>
									<div className="la-card-head">
										<div className="la-learner-identity flex-1">
											<span
												className={`la-avatar la-avatar-${tone}`}
												aria-hidden="true"
											>
												{initial}
											</span>
											<div className="la-learner-text">
												<h3 className="la-learner-name m-0">
													{learner.displayName}
												</h3>
												<span className="la-learner-email">
													{learner.email ?? adminT("noEmailProvided")}
												</span>
											</div>
										</div>
										<span
											className={`la-streak-pill${learner.streak === 0 ? " la-streak-pill-zero" : ""}`}
										>
											<Flame size={14} aria-hidden="true" />
											<span>{formatNumber(learner.streak)} {" "}{adminT("days")}</span>
										</span>
									</div>

									<div className="la-card-metrics la-card-metrics-2">
										<div className="la-metric-item">
											<span className="la-metric-label">{adminT("wordsRemembered")}</span>
											<span className="la-metric-value">
												{formatNumber(learner.wordsRemembered)}
											</span>
										</div>
										<div className="la-metric-item">
											<span className="la-metric-label">{adminT("topicsCompleted")}</span>
											<span className="la-metric-value">
												{formatNumber(learner.topicsCompleted)}
											</span>
										</div>
										<div className="la-metric-item col-span-2">
											<span className="la-metric-label">
												{adminT("latestActivity")}</span>
											<span className="la-metric-value">
												{adminLabel(formatVietnameseDateTime(learner.lastActiveAt))}
											</span>
										</div>
									</div>

									<button
										type="button"
										className="qt-btn qt-btn-outline w-full"
										onClick={() => setSelectedLearner(learner)}
									>
										<span>{adminT("viewProgressByTopic")}</span>
									</button>
								</article>
							);
						})}
					</div>

					<div className="qt-pager" data-testid="learning-learners-pager">
						<span className="qt-pager-info">
							{adminT("showing")}{" "}{rangeStart}–{rangeEnd} {" "}{adminT("of")}{" "}{formatNumber(total)} {" "}{adminT("learnersPage")}{" "}{page}/{totalPages}
						</span>
						<div className="qt-pager-btns">
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={page <= 1 || loading}
								onClick={() => setPage((p) => Math.max(1, p - 1))}
							>
								<ChevronLeft size={16} aria-hidden="true" />
								<span>{adminT("previous")}</span>
							</button>
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={page >= totalPages || loading}
								onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
							>
								<span>{adminT("nextLabel")}</span>
								<ChevronRight size={16} aria-hidden="true" />
							</button>
						</div>
					</div>
				</>
			)}

			<LearnerDetailDrawer
				key={selectedLearner?.userId ?? "none"}
				learner={selectedLearner}
				client={client}
				canManage={canManage}
				onChanged={loadLearners}
				onClose={() => setSelectedLearner(null)}
			/>
		</div>
	);
}

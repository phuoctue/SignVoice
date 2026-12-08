"use client";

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
	const [detail, setDetail] = useState<LearningLearnerDetail | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const closeBtnRef = useRef<HTMLButtonElement | null>(null);
	const abortRef = useRef<AbortController | null>(null);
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
							"Không thể tải tiến độ chi tiết của học viên.",
						),
					);
				}
			} finally {
				if (!controller.signal.aborted) setLoading(false);
			}
		},
		[client],
	);

	useEffect(() => {
		if (!learner) {
			setDetail(null);
			setError(null);
			return;
		}
		void loadDetail(learner.userId);
		return () => {
			abortRef.current?.abort();
		};
	}, [learner, loadDetail]);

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
				"Không thể lưu thay đổi tiến độ. Vui lòng thử lại.",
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

	const activeLearner = detail?.learner ?? learner;
	const tone = learnerAvatarTone(activeLearner.displayName);
	const initial = learnerAvatarInitial(activeLearner.displayName);

	return (
		<ModalDialog
			open
			onClose={resetTarget ? closeReset : onClose}
			canClose={!busy}
			ariaLabel={
				resetTarget
					? "Xác nhận học lại của học viên"
					: `Tiến độ học tập của ${activeLearner.displayName}`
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
						}, "Đã đặt lại tiến độ. Bản sao lưu được giữ 30 ngày.")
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
								<span className="la-learner-email">
									{activeLearner.email ?? "Chưa cập nhật email"}
								</span>
							</div>
						</div>
						<button
							ref={closeBtnRef}
							type="button"
							className="qt-icon-btn"
							aria-label="Đóng chi tiết học viên"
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
								<summary>Thao tác học viên</summary>
								<button
									className="qt-btn qt-btn-danger"
									type="button"
									disabled={busy}
									onClick={() => showReset({})}
								>
									Học lại từ đầu
								</button>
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
										Mã sao lưu:{" "}
										<code className="la-student-backup-id">{backupId}</code> (30
										ngày). Chỉ khôi phục khi chưa có tiến độ mới trong phạm vi
										đã xóa.
									</p>
									<button
										className="qt-btn qt-btn-outline"
										type="button"
										disabled={busy}
										onClick={() =>
											void action(async () => {
												await client.student.restore(learner.userId, backupId);
												setBackupId(null);
											}, "Đã khôi phục tiến độ từ bản sao lưu.")
										}
									>
										Khôi phục bản sao lưu vừa tạo
									</button>
								</div>
							)}
						</>
					)}
					{error && detail && <p role="alert">{error}</p>}

					<section className="la-drawer-summary" aria-label="Tóm tắt học viên">
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">Từ đã nhớ</span>
							<span className="la-drawer-stat-val">
								{formatNumber(activeLearner.wordsRemembered)}
							</span>
						</div>
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">Chuỗi ngày</span>
							<span className="la-drawer-stat-val">
								{formatNumber(activeLearner.streak)} ngày
							</span>
						</div>
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">Chủ đề hoàn thành</span>
							<span className="la-drawer-stat-val">
								{formatNumber(activeLearner.topicsCompleted)}
							</span>
						</div>
						<div className="la-drawer-stat">
							<span className="la-drawer-stat-label">Hoạt động gần nhất</span>
							<span className="la-drawer-stat-val">
								{formatVietnameseDateTime(activeLearner.lastActiveAt)}
							</span>
						</div>
					</section>

					<div className="flex flex-col gap-3">
						<h3 className="la-drawer-section-title">Tiến độ theo chủ đề</h3>

						{loading && !detail ? (
							<ListSkeleton
								variant="rows"
								count={3}
								label="Đang tải tiến độ từng chủ đề…"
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
									<span>{error}</span>
								</div>
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm"
									onClick={() => void loadDetail(learner.userId)}
								>
									<RefreshCw size={15} aria-hidden="true" />
									<span>Thử lại</span>
								</button>
							</div>
						) : !detail || detail.topics.length === 0 ? (
							<div className="qt-empty-box" data-testid="learning-drawer-empty">
								<BookOpen
									size={28}
									className="qt-empty-icon"
									aria-hidden="true"
								/>
								<h3>Chưa có tiến độ chủ đề</h3>
								<p>Học viên này chưa ghi nhận lượt học nào trong các chủ đề.</p>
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
													{topic.title}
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
														? "Hoàn thành"
														: topic.status === "HIDDEN"
															? formatTopicStatusLabel(topic.status)
															: `${pct}%`}
												</AdminBadge>
											</div>

											<div
												className="la-bar-track"
												role="progressbar"
												aria-label={`Tiến độ ${topic.title}`}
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
													Đã nhớ: {formatNumber(topic.remembered)}/
													{formatNumber(topic.wordCount)} từ
												</span>
												<span>Đang học: {formatNumber(topic.learning)}</span>
												<span>Ôn tập: {formatNumber(topic.review)}</span>
												<span>
													Đạt camera: {formatNumber(topic.cameraPassed)}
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
}: {
	client: LearningAdminClient;
	canManage?: boolean;
	refreshSignal: number;
}) {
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
					"Không thể tải danh sách học viên. Vui lòng thử lại.",
				),
			);
		} finally {
			if (!controller.signal.aborted && version === versionRef.current) {
				setLoading(false);
			}
		}
	}, [client, search, page]);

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
				<search className="la-toolbar-search" aria-label="Tìm kiếm học viên">
					<form className="qt-search-form" onSubmit={handleSearchSubmit}>
						<Search
							size={18}
							className="shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<label htmlFor={searchId} className="sr-only">
							Tìm kiếm học viên theo tên hoặc email
						</label>
						<input
							id={searchId}
							type="search"
							className="qt-search-input"
							placeholder="Tìm kiếm học viên theo tên hoặc email..."
							value={searchInput}
							maxLength={100}
							data-testid="learning-learners-search"
							onChange={(event) => setSearchInput(event.currentTarget.value)}
						/>
						{searchInput.length > 0 && (
							<button
								type="button"
								className="qt-search-btn"
								aria-label="Xóa từ khóa tìm kiếm"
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
							Tìm
						</button>
					</form>
				</search>

				{data && (
					<div className="la-toolbar-right">
						<AdminBadge variant="neutral">
							{formatNumber(total)} học viên
						</AdminBadge>
					</div>
				)}
			</div>

			{loading && !data ? (
				<ListSkeleton
					variant="rows"
					count={5}
					label="Đang tải danh sách học viên…"
				/>
			) : error && !data ? (
				<div className="qt-error-card" data-testid="learning-learners-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5 shrink-0" />
						<span>{error}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void loadLearners()}
					>
						<RefreshCw size={15} aria-hidden="true" />
						<span>Thử lại</span>
					</button>
				</div>
			) : items.length === 0 ? (
				<div className="qt-empty-box" data-testid="learning-learners-empty">
					<Users size={32} className="qt-empty-icon" aria-hidden="true" />
					<h3>Không tìm thấy học viên</h3>
					<p>
						{search
							? "Không có học viên nào khớp với tên hoặc email bạn vừa nhập."
							: "Chưa có học viên nào đăng ký chủ đề học tập."}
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
							Xóa từ khóa
						</button>
					)}
				</div>
			) : (
				<>
					{loading && (
						<div className="qt-progress-slot">
							<div
								className="qt-progress"
								role="progressbar"
								aria-label="Đang cập nhật danh sách học viên"
							/>
						</div>
					)}

					{/* Desktop table */}
					<div className="qt-table-card la-desktop-only">
						<div className="qt-table-scroll">
							<table className="qt-table" data-testid="learning-learners-table">
								<thead>
									<tr>
										<th>Học viên</th>
										<th className="qt-col-right">Từ đã nhớ</th>
										<th>Chuỗi ngày</th>
										<th className="qt-col-right">Chủ đề hoàn thành</th>
										<th>Hoạt động gần nhất</th>
										<th className="qt-col-right">Chi tiết</th>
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
																{learner.email ?? "Chưa cập nhật email"}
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
														<span>{formatNumber(learner.streak)} ngày</span>
													</span>
												</td>
												<td className="qt-col-right la-num-cell">
													{formatNumber(learner.topicsCompleted)}
												</td>
												<td className="qt-cell-muted">
													{formatVietnameseDateTime(learner.lastActiveAt)}
												</td>
												<td className="qt-col-right">
													<button
														type="button"
														className="qt-btn qt-btn-outline qt-btn-sm"
														data-testid={`learner-detail-btn-${learner.userId}`}
														onClick={() => setSelectedLearner(learner)}
													>
														<span>Xem tiến độ</span>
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
													{learner.email ?? "Chưa cập nhật email"}
												</span>
											</div>
										</div>
										<span
											className={`la-streak-pill${learner.streak === 0 ? " la-streak-pill-zero" : ""}`}
										>
											<Flame size={14} aria-hidden="true" />
											<span>{formatNumber(learner.streak)} ngày</span>
										</span>
									</div>

									<div className="la-card-metrics la-card-metrics-2">
										<div className="la-metric-item">
											<span className="la-metric-label">Từ đã nhớ</span>
											<span className="la-metric-value">
												{formatNumber(learner.wordsRemembered)}
											</span>
										</div>
										<div className="la-metric-item">
											<span className="la-metric-label">Chủ đề hoàn thành</span>
											<span className="la-metric-value">
												{formatNumber(learner.topicsCompleted)}
											</span>
										</div>
										<div className="la-metric-item col-span-2">
											<span className="la-metric-label">
												Hoạt động gần nhất
											</span>
											<span className="la-metric-value">
												{formatVietnameseDateTime(learner.lastActiveAt)}
											</span>
										</div>
									</div>

									<button
										type="button"
										className="qt-btn qt-btn-outline w-full"
										onClick={() => setSelectedLearner(learner)}
									>
										<span>Xem tiến độ từng chủ đề</span>
									</button>
								</article>
							);
						})}
					</div>

					<div className="qt-pager" data-testid="learning-learners-pager">
						<span className="qt-pager-info">
							Hiển thị {rangeStart}–{rangeEnd} trên {formatNumber(total)} học
							viên · Trang {page}/{totalPages}
						</span>
						<div className="qt-pager-btns">
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={page <= 1 || loading}
								onClick={() => setPage((p) => Math.max(1, p - 1))}
							>
								<ChevronLeft size={16} aria-hidden="true" />
								<span>Trước</span>
							</button>
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={page >= totalPages || loading}
								onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
							>
								<span>Sau</span>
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

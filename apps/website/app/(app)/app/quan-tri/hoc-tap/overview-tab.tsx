"use client";

import {
	Activity,
	ArrowRight,
	BookOpen,
	Camera,
	CheckCircle2,
	RefreshCw,
	Users,
} from "lucide-react";
import { ListSkeleton } from "../../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import {
	formatNumber,
	formatPercent,
	type LearningOverview,
	toPercentValue,
} from "./learning-admin-data";

export function OverviewTab({
	data,
	loading,
	error,
	onRetry,
	onOpenTopics,
}: {
	data: LearningOverview | null;
	loading: boolean;
	error: string | null;
	onRetry: () => void;
	onOpenTopics: () => void;
}) {
	if (loading && !data) {
		return (
			<div className="flex flex-col gap-5" data-testid="learning-overview-loading">
				<ListSkeleton variant="stats" count={4} label="Đang tải tổng quan học tập…" />
				<ListSkeleton variant="rows" count={4} label="" />
			</div>
		);
	}

	if (error && !data) {
		return (
			<div className="qt-error-card" data-testid="learning-overview-error">
				<div className="qt-error-msg" role="alert">
					<MaterialIcon name="info_outline" className="size-5 shrink-0" />
					<span>{error}</span>
				</div>
				<button
					type="button"
					className="qt-btn qt-btn-outline qt-btn-sm"
					onClick={onRetry}
				>
					<RefreshCw size={15} aria-hidden="true" />
					<span>Thử lại</span>
				</button>
			</div>
		);
	}

	const stats = data ?? {
		learners: 0,
		activeLast7Days: 0,
		wordsRemembered: 0,
		cameraPassRate: 0,
		cameraAttempted: 0,
		cameraPassed: 0,
		topTopics: [],
	};

	const cameraHint =
		stats.cameraAttempted > 0
			? `${formatNumber(stats.cameraPassed)}/${formatNumber(stats.cameraAttempted)} lượt đạt`
			: "Tỉ lệ vượt qua bài tập camera";

	return (
		<div className="flex flex-col gap-5" data-testid="learning-overview-panel">
			{error && (
				<div className="qt-error-card" role="alert">
					<div className="qt-error-msg">
						<MaterialIcon name="info_outline" className="size-5 shrink-0" />
						<span>{error}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={onRetry}
					>
						Thử lại
					</button>
				</div>
			)}

			<section
				className="la-kpi-grid"
				aria-label="Chỉ số tổng quan học tập"
				data-testid="learning-overview-stats"
			>
				<div className="la-kpi-card" data-testid="learning-stat-learners">
					<div className="la-kpi-head">
						<span className="qt-kpi-icon qt-kpi-icon-users">
							<Users size={20} aria-hidden="true" />
						</span>
					</div>
					<div>
						<span className="la-kpi-value">{formatNumber(stats.learners)}</span>
						<span className="la-kpi-label">Học viên</span>
						<span className="la-kpi-hint">Đã tham gia ít nhất 1 chủ đề</span>
					</div>
				</div>

				<div className="la-kpi-card" data-testid="learning-stat-active7d">
					<div className="la-kpi-head">
						<span className="qt-kpi-icon qt-kpi-icon-dictionary">
							<Activity size={20} aria-hidden="true" />
						</span>
					</div>
					<div>
						<span className="la-kpi-value">
							{formatNumber(stats.activeLast7Days)}
						</span>
						<span className="la-kpi-label">Hoạt động 7 ngày</span>
						<span className="la-kpi-hint">Học viên có tương tác gần đây</span>
					</div>
				</div>

				<div className="la-kpi-card" data-testid="learning-stat-remembered">
					<div className="la-kpi-head">
						<span className="qt-kpi-icon qt-kpi-icon-published">
							<CheckCircle2 size={20} aria-hidden="true" />
						</span>
					</div>
					<div>
						<span className="la-kpi-value">
							{formatNumber(stats.wordsRemembered)}
						</span>
						<span className="la-kpi-label">Từ đã nhớ</span>
						<span className="la-kpi-hint">Tổng lượt từ đạt mức đã nhớ</span>
					</div>
				</div>

				<div className="la-kpi-card" data-testid="learning-stat-camera">
					<div className="la-kpi-head">
						<span className="qt-kpi-icon qt-kpi-icon-sessions">
							<Camera size={20} aria-hidden="true" />
						</span>
					</div>
					<div>
						<span className="la-kpi-value">
							{formatPercent(stats.cameraPassRate)}
						</span>
						<span className="la-kpi-label">Tỉ lệ đạt camera</span>
						<span className="la-kpi-hint">{cameraHint}</span>
					</div>
				</div>
			</section>

			<section
				className="qt-panel-card"
				aria-label="Chủ đề được học nhiều"
				data-testid="learning-top-topics"
			>
				<div className="qt-panel-head">
					<div>
						<h2>Chủ đề được học nhiều</h2>
						<p className="mt-1 mb-0 text-sm text-muted-foreground">
							Xếp hạng theo số lượng học viên đang tham gia và mức độ hoàn thành trung bình.
						</p>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={onOpenTopics}
						data-testid="learning-open-all-topics"
					>
						<span>Quản lý chủ đề</span>
						<ArrowRight size={15} aria-hidden="true" />
					</button>
				</div>

				{stats.topTopics.length === 0 ? (
					<div className="qt-empty-box" data-testid="learning-top-topics-empty">
						<BookOpen size={30} className="qt-empty-icon" aria-hidden="true" />
						<h3>Chưa có chủ đề nổi bật</h3>
						<p>
							Khi học viên bắt đầu đăng ký và luyện tập các chủ đề, thống kê hoàn thành sẽ hiển thị tại đây.
						</p>
					</div>
				) : (
					<div className="la-top-list">
						{stats.topTopics.map((topic, index) => {
							const pct = toPercentValue(topic.completionRate);
							return (
								<div
									key={topic.topicId}
									className="la-top-item"
									data-testid={`learning-top-topic-${topic.topicId}`}
								>
									<div className="la-top-item-head">
										<div className="la-top-item-title-wrap">
											<span className="la-rank-pill">#{index + 1}</span>
											<span className="la-top-item-title">{topic.title}</span>
										</div>
										<div className="la-top-item-meta">
											<span>{formatNumber(topic.learners)} học viên</span>
											<span className="la-top-item-pct">{pct}%</span>
										</div>
									</div>
									<div
										className="la-bar-track"
										role="progressbar"
										aria-label={`Tỉ lệ hoàn thành ${topic.title}`}
										aria-valuenow={pct}
										aria-valuemin={0}
										aria-valuemax={100}
									>
										<div
											className={`la-bar-fill${pct >= 100 ? " la-bar-fill-done" : ""}`}
											style={{ width: `${pct}%` }}
										/>
									</div>
								</div>
							);
						})}
					</div>
				)}
			</section>
		</div>
	);
}

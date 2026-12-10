import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../components/app-link";
import { Button } from "../../../components/ui-app/button";
import {
	MaterialIcon,
	type MaterialIconName,
} from "../../../components/ui-app/material-icon";
import { learningInsightsRoute } from "../../../lib/app-routes";
import { lazyDateFormat } from "../../../lib/lazy-date-format";
// These blocks also render outside Home, so they bring their own styles.
import "./home.css";

type LearningRecord = Record<string, unknown>;
const syncTime = lazyDateFormat({
	hour: "2-digit",
	minute: "2-digit",
	second: "2-digit",
	hourCycle: "h23",
});

function count(data: LearningRecord | undefined, key: string) {
	const value = data?.[key];
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: 0;
}

function dateLabel(value: unknown, short = false) {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
		return "Chưa có ngày";
	return value
		.split("-")
		.reverse()
		.slice(0, short ? 2 : 3)
		.join("/");
}

function Goal({
	done,
	target,
	label,
	suffix,
	completedLabel,
	icon,
}: {
	done: number;
	target: number;
	label: string;
	suffix: string;
	completedLabel: string;
	icon: MaterialIconName;
}) {
	const complete = target > 0 && done >= target;
	const ratio = target > 0 ? Math.min(1, done / target) : 0;
	return (
		<div className="home-goal" data-complete={complete}>
			<div className="home-goal-title" aria-live="polite">
				<MaterialIcon
					name={complete ? "check_circle_rounded" : icon}
					className="size-[34px] shrink-0"
				/>
				<span>
					{label} {done}/{target} {suffix}
				</span>
			</div>
			<div className="home-goal-track" aria-hidden="true">
				<span style={{ width: `${ratio * 100}%` }} />
			</div>
			<strong>
				{complete ? completedLabel : `Còn ${target - done} từ để hoàn thành`}
			</strong>
		</div>
	);
}

export function DailyGoals({
	today,
	goals,
	error,
	loadedAt,
	onEdit,
}: {
	today?: LearningRecord;
	goals?: LearningRecord;
	error?: string;
	loadedAt?: Date;
	onEdit?: () => void;
}) {
	const fresh = count(today, "newWords");
	const review = count(today, "reviewed");
	const freshTarget = count(goals, "newWords");
	const reviewTarget = count(goals, "reviewWords");
	const complete =
		freshTarget > 0 &&
		reviewTarget > 0 &&
		fresh >= freshTarget &&
		review >= reviewTarget;
	return (
		<section
			className="home-card home-goals"
			data-testid="home-goals"
			aria-labelledby="home-goals-title"
		>
			<div className="home-section-title">
				<div>
					<h2 id="home-goals-title">Mục tiêu hôm nay</h2>
					{today?.date && typeof today.date === "string" ? (
						<p>{dateLabel(today.date)}</p>
					) : null}
				</div>
				{onEdit ? <Button variant="ghost" className="home-text-button" onClick={onEdit}>
					<MaterialIcon name="tune_rounded" className="size-[18px]" /> Đổi mục tiêu
				</Button> : <Button asChild variant="ghost" className="home-text-button">
					<AppLink href={learningInsightsRoute.next}>
						<MaterialIcon name="tune_rounded" className="size-[18px]" /> Xem
						&amp; đổi mục tiêu
					</AppLink>
				</Button>}
			</div>
			<Goal
				done={fresh}
				target={freshTarget}
				label="Đã học"
				suffix="từ mới"
				completedLabel="Hoàn thành mục tiêu học"
				icon="auto_stories_rounded"
			/>
			<Goal
				done={review}
				target={reviewTarget}
				label="Đã ôn"
				suffix="từ/câu"
				completedLabel="Hoàn thành mục tiêu ôn"
				icon="replay_rounded"
			/>
			{complete && (
				<p className="home-goals-complete">
					Bạn đã hoàn thành cả hai mục tiêu hôm nay!
				</p>
			)}
			<div className="home-synced">
				<MaterialIcon
					name={error ? "cloud_off_rounded" : "sync_rounded"}
					className="home-icon size-4"
				/>
				<span>
					{error ? "Đang giữ số liệu lần cập nhật trước" : "Đã cập nhật"}
				</span>
				{loadedAt && (
					<time dateTime={loadedAt.toISOString()}>
						· {syncTime().format(loadedAt)}
					</time>
				)}
			</div>
			{error && (
				<div className="home-notice">
					<MaterialIcon name="info_outline" className="size-[19px]" />
					{error}
				</div>
			)}
			<details>
				<summary>Cách tính mục tiêu</summary>
				<p>
					Từ mới là lần đầu ghi nhận tiến độ của từ. Mục tiêu ôn cộng từ trong quiz
					chọn video/nhớ lại/camera đã được máy chủ ghi nhận và câu trong chế độ ôn đã được chấm, mỗi từ hoặc câu tính
					một lần trong ngày, kể cả trả lời sai. Ôn câu là mục tiêu mềm; có thể ôn tiếp
					sau khi đạt. Chi tiết từng ngày bên dưới chỉ liệt kê từ.
				</p>
			</details>
		</section>
	);
}

export function LearningActivityChart({ days, onOpen }: { days: LearningRecord[]; onOpen?: (date: unknown) => void }) {
	const [selected, setSelected] = useState<number>();
	const columns = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const scroll = columns.current;
		if (scroll) scroll.scrollLeft = scroll.scrollWidth;
	}, []);
	const active = Math.min(selected ?? days.length - 1, days.length - 1);
	const chosen = days[active];
	const maximum = Math.max(
		1,
		...days.map((day) =>
			Math.max(count(day, "learned"), count(day, "reviewed")),
		),
	);
	return (
		<div className="home-chart">
			<div className="home-chart-legend">
				<span>Học</span>
				<span>Ôn</span>
			</div>
			<div className="home-chart-columns" ref={columns}>
				{days.map((day, index) => {
					const fullDate = dateLabel(day.date);
					const shortDate = dateLabel(day.date, true);
					const learned = count(day, "learned");
					const reviewed = count(day, "reviewed");
					return (
						<button
							// biome-ignore lint/suspicious/noArrayIndexKey: Chart positions distinguish missing or duplicate dates.
							key={`${fullDate}:${index}`}
							type="button"
							onClick={() => { setSelected(index); onOpen?.(day.date); }}
							aria-pressed={index === active}
							title={`${fullDate}: học ${learned}, ôn ${reviewed}`}
						>
							<span className="home-chart-values" aria-hidden="true">
								<span>
									{typeof day.learned === "number" ? learned : "—"}
								</span>
								<span>
									{typeof day.reviewed === "number" ? reviewed : "—"}
								</span>
							</span>
							<span className="home-chart-bars" aria-hidden="true">
								<span
									style={{ height: (learned / maximum) * 104 }}
								/>
								<span
									style={{ height: (reviewed / maximum) * 104 }}
								/>
							</span>
							<span>
								{shortDate}
								<span className="sr-only">
									{fullDate !== shortDate ? ` (${fullDate})` : ""}: học {learned} từ, ôn {reviewed} từ/câu
								</span>
							</span>
						</button>
					);
				})}
			</div>
			<p role="status">
				Ngày {dateLabel(chosen.date)}: học {count(chosen, "learned")} từ · ôn{" "}
				{count(chosen, "reviewed")} từ/câu
			</p>
			<p>Rê chuột hoặc nhấp cột để xem từng ngày.</p>
		</div>
	);
}

export function Activity({ days }: { days: LearningRecord[] }) {
	return (
		<section
			className="home-card home-activity"
			data-testid="home-activity"
			aria-labelledby="home-activity-title"
		>
			<h2 id="home-activity-title">Hoạt động 7 ngày</h2>
			<p>Số từ mới và từ/câu đã ôn mỗi ngày</p>
			{days.length ? (
				<LearningActivityChart days={days} />
			) : (
				<p className="home-activity-empty">Chưa có hoạt động trong kỳ.</p>
			)}
			<Button asChild variant="ghost" className="home-text-button">
				<AppLink href={learningInsightsRoute.next}>Xem tiến độ chi tiết</AppLink>
			</Button>
		</section>
	);
}

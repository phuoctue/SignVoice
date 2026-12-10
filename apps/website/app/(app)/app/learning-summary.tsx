import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../components/app-link";
import { Button } from "../../../components/ui-app/button";
import {
	MaterialIcon,
	type MaterialIconName,
} from "../../../components/ui-app/material-icon";
import { learningInsightsRoute } from "../../../lib/app-routes";
import { useReviewCopy } from "../../../lib/i18n/learning-review-client";
import type { ReviewCopy } from "../../../lib/i18n/learning-review";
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

const enDay = { full: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }),
	short: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }) };

/** Calendar days arrive as YYYY-MM-DD; Vietnamese keeps day/month/year and English spells the month. */
export function dateLabel(value: unknown, copy: Pick<ReviewCopy, "locale" | "t">, short = false) {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
		return copy.t("noDate");
	if (copy.locale === "en") return enDay[short ? "short" : "full"].format(new Date(`${value}T00:00:00Z`));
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
	const { t } = useReviewCopy();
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
				{complete ? completedLabel : t("gRemaining", { count: target - done })}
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
	const copy = useReviewCopy();
	const { t } = copy;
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
					<h2 id="home-goals-title">{t("gTitle")}</h2>
					{today?.date && typeof today.date === "string" ? (
						<p>{dateLabel(today.date, copy)}</p>
					) : null}
				</div>
				{onEdit ? <Button variant="ghost" className="home-text-button" onClick={onEdit}>
					<MaterialIcon name="tune_rounded" className="size-[18px]" /> {t("gEdit")}
				</Button> : <Button asChild variant="ghost" className="home-text-button">
					<AppLink href={learningInsightsRoute.next}>
						<MaterialIcon name="tune_rounded" className="size-[18px]" /> {t("gViewEdit")}
					</AppLink>
				</Button>}
			</div>
			<Goal
				done={fresh}
				target={freshTarget}
				label={t("gLearned")}
				suffix={t("gNewWordsSuffix")}
				completedLabel={t("gLearnDone")}
				icon="auto_stories_rounded"
			/>
			<Goal
				done={review}
				target={reviewTarget}
				label={t("gReviewed")}
				suffix={t("gReviewSuffix")}
				completedLabel={t("gReviewDone")}
				icon="replay_rounded"
			/>
			{complete && (
				<p className="home-goals-complete">
					{t("gBothDone")}
				</p>
			)}
			<div className="home-synced">
				<MaterialIcon
					name={error ? "cloud_off_rounded" : "sync_rounded"}
					className="home-icon size-4"
				/>
				<span>
					{error ? t("gKeepPrevious") : t("gUpdated")}
				</span>
				{loadedAt && (
					<time dateTime={loadedAt.toISOString()}>
						· {syncTime(copy.locale).format(loadedAt)}
					</time>
				)}
			</div>
			{error && (
				<div className="home-notice">
					<MaterialIcon name="info_outline" className="size-[19px]" />
					{t("homeLearningError")}
				</div>
			)}
			<details>
				<summary>{t("gHow")}</summary>
				<p>
					{t("gHowBody")}
				</p>
			</details>
		</section>
	);
}

export function LearningActivityChart({ days, onOpen }: { days: LearningRecord[]; onOpen?: (date: unknown) => void }) {
	const copy = useReviewCopy();
	const { t } = copy;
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
				<span>{t("gLearnedShort")}</span>
				<span>{t("gReviewedShort")}</span>
			</div>
			<div className="home-chart-columns" ref={columns}>
				{days.map((day, index) => {
					const fullDate = dateLabel(day.date, copy);
					const shortDate = dateLabel(day.date, copy, true);
					const learned = count(day, "learned");
					const reviewed = count(day, "reviewed");
					return (
						<button
							// biome-ignore lint/suspicious/noArrayIndexKey: Chart positions distinguish missing or duplicate dates.
							key={`${fullDate}:${index}`}
							type="button"
							onClick={() => { setSelected(index); onOpen?.(day.date); }}
							aria-pressed={index === active}
							title={t("gChartTitle", { date: fullDate, learned, reviewed })}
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
									{fullDate !== shortDate ? ` (${fullDate})` : ""}{t("gChartSr", { learned, reviewed })}
								</span>
							</span>
						</button>
					);
				})}
			</div>
			<p role="status">
				{t("gChartStatus", { date: dateLabel(chosen.date, copy), learned: count(chosen, "learned"), reviewed: count(chosen, "reviewed") })}
			</p>
			<p>{t("gChartHint")}</p>
		</div>
	);
}

export function Activity({ days }: { days: LearningRecord[] }) {
	const { t } = useReviewCopy();
	return (
		<section
			className="home-card home-activity"
			data-testid="home-activity"
			aria-labelledby="home-activity-title"
		>
			<h2 id="home-activity-title">{t("gActivityTitle")}</h2>
			<p>{t("gActivitySub")}</p>
			{days.length ? (
				<LearningActivityChart days={days} />
			) : (
				<p className="home-activity-empty">{t("gNoActivity")}</p>
			)}
			<Button asChild variant="ghost" className="home-text-button">
				<AppLink href={learningInsightsRoute.next}>{t("gDetailLink")}</AppLink>
			</Button>
		</section>
	);
}

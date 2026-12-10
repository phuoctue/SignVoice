"use client";

import { BookOpen, CheckCircle2, Info, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { useReviewCopy } from "../../../../../lib/i18n/learning-review-client";
import {
	formatMistakeDate,
	mapMistakesError,
	shouldShowMistakesPager,
} from "../../../../../lib/learning-mistakes";
import {
	fetchSentenceMistakes,
	sentenceMistakeExerciseLabel,
	sentenceMistakeHref,
	sentenceUnavailableReason,
	type SentenceMistakesData,
} from "../../../../../lib/sentence-mistakes";
import { LearningError, LearningPager } from "../learn-controls";

const SENTENCE_SKELETONS = ["sm-sk-1", "sm-sk-2"] as const;

export function SentenceMistakes({ revision }: { revision: number }) {
	const copy = useReviewCopy();
	const { t } = copy;
	const { id: accountId, request } = useAppAccount();
	const [page, setPage] = useState(1);
	const [retry, setRetry] = useState(0);
	const [state, setState] = useState<{
		owner: string | null;
		data?: SentenceMistakesData;
		error?: string;
	}>();
	const [loading, setLoading] = useState(true);

	// biome-ignore lint/correctness/useExhaustiveDependencies: revision and retry explicitly reload receipts.
	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		setState(undefined);
		void fetchSentenceMistakes(request, page, controller.signal)
			.then((data) => {
				if (!controller.signal.aborted) {
					setState({ owner: accountId, data });
					const lastPage = Math.max(1, data.pagination.totalPages);
					if (page > lastPage) setPage(lastPage);
				}
			})
			.catch((error) => {
				if (!controller.signal.aborted) {
					setState({
						owner: accountId,
						error: mapMistakesError(error, t("smLoadFailed"), copy),
					});
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [request, accountId, page, revision, retry, copy, t]);

	const data = state?.owner === accountId ? state.data : undefined;
	const totalPages = Math.max(1, data?.pagination.totalPages ?? 1);

	return (
		<section
			className="sentence-mistakes"
			aria-labelledby="sentence-mistakes-heading"
			aria-busy={loading}
			data-testid="sentence-mistakes-section"
		>
			<div className="sentence-mistakes-head">
				<div className="sentence-mistakes-copy">
					<h2 id="sentence-mistakes-heading">{t("smTitle")}</h2>
					<p className="sentence-mistakes-helper">{t("smIntro")}</p>
				</div>
				{data && (
					<div
						className="mistakes-counts-row"
						role="status"
						data-testid="sentence-mistakes-counts"
					>
						<span className="mistakes-count-pill" data-tone="warn">
							{t("smCountUnresolved", { count: data.counts.unresolved })}
						</span>
						<span className="mistakes-count-pill" data-tone="done">
							{t("smCountResolved", { count: data.counts.resolved })}
						</span>
						{data.counts.unavailable > 0 && (
							<span className="mistakes-count-pill" data-tone="muted">
								{t("smCountUnavailable", { count: data.counts.unavailable })}
							</span>
						)}
					</div>
				)}
			</div>

			{loading && !data && (
				<div
					className="sentence-mistakes-skeleton"
					role="status"
					aria-label={t("smLoading")}
				>
					{SENTENCE_SKELETONS.map((key) => (
						<div className="review-skeleton-card" key={key}>
							<span className="app-skeleton-line app-skeleton-title" />
							<span className="app-skeleton-line app-skeleton-mid" />
						</div>
					))}
				</div>
			)}

			{state?.owner === accountId && state.error && (
				<LearningError
					message={state.error}
					retry={() => setRetry((v) => v + 1)}
				/>
			)}

			{data && data.pagination.total === 0 && (
				<div
					className="mistakes-empty-compact"
					role="status"
					data-testid="sentence-mistakes-empty"
				>
					<div className="mistakes-empty-compact-body">
						<span className="mistakes-empty-compact-icon" aria-hidden="true">
							<CheckCircle2 size={20} />
						</span>
						<p>{t("smEmpty")}</p>
					</div>
					<Button variant="outline" size="sm" asChild>
						<AppLink href="/app/tu-dien">
							<BookOpen size={15} aria-hidden="true" />
							{t("rhExploreTopics")}
						</AppLink>
					</Button>
				</div>
			)}

			{data && data.items.length > 0 && (
				<>
					<div className="mistakes-list" data-testid="sentence-mistakes-list">
						{data.items.map((item) => {
							const href = sentenceMistakeHref(item);
							return (
								<article
									key={`${item.unitId}:${item.contentVersion}`}
									className={`mistakes-card sentence-mistake-card${item.available ? "" : " sentence-mistake-unavailable"}`}
									data-available={item.available ? "true" : "false"}
									data-testid="sentence-mistake-item"
								>
									<div className="mistakes-card-body">
										<div className="mistakes-card-head">
											<div className="mistakes-word-block">
												<h3
													className="sentence-mistake-title"
													title={item.title}
													lang="vi"
												>
													{item.title}
												</h3>
												<div className="sentence-mistake-submeta">
													<span className="mistakes-topic-name" lang="vi">
														{item.topicName}
													</span>
													<span className="sentence-mistake-tag">
														{sentenceMistakeExerciseLabel(
															item.exerciseTypes,
															copy,
														)}
													</span>
													<span className="sentence-mistake-version">
														{t("smVersion", { version: item.contentVersion })}
													</span>
												</div>
											</div>
											<span
												className="mistakes-status-chip"
												data-status={!item.available ? "unavailable" : undefined}
												data-resolved={
													item.available
														? item.resolved
															? "true"
															: "false"
														: undefined
												}
												data-testid="sentence-mistake-status-chip"
											>
												{!item.available
													? t("smUnavailable")
													: item.resolved
														? t("smResolved")
														: t("smNeedsMore")}
											</span>
										</div>

										<div className="mistakes-meta-row">
											<span>
												{t("smMissLine", {
													misses: item.misses,
													attempts: item.attempts,
													date: formatMistakeDate(
														item.lastWrongAt,
														undefined,
														copy,
													),
												})}
											</span>
										</div>

										<div className="sentence-mistake-footer">
											{href ? (
												<Button
													variant={item.resolved ? "outline" : "default"}
													size="sm"
													className="sentence-mistake-cta"
													asChild
												>
													<AppLink href={href}>
														<Play size={14} aria-hidden="true" />
														{t("smPracticeAgain")}
													</AppLink>
												</Button>
											) : (
												<p className="sentence-mistake-reason">
													<Info size={15} aria-hidden="true" />
													<span>
														{sentenceUnavailableReason(
															item.unavailableReason,
															copy,
														)}
													</span>
												</p>
											)}
										</div>
									</div>
								</article>
							);
						})}
					</div>

					{shouldShowMistakesPager(data.pagination) && (
						<>
							<LearningPager
								page={data.pagination.page}
								pages={totalPages}
								busy={loading}
								change={setPage}
							/>
							<p className="hub-pagination-total">
								{t("smPageTotal", {
									page: data.pagination.page,
									pages: totalPages,
									total: data.pagination.total,
								})}
							</p>
						</>
					)}
				</>
			)}
		</section>
	);
}

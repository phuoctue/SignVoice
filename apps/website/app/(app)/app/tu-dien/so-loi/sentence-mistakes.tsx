"use client";

import { useEffect, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { usePagerLabels, useReviewCopy } from "../../../../../lib/i18n/learning-review-client";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import {
	formatMistakeDate,
	mapMistakesError,
} from "../../../../../lib/learning-mistakes";
import {
	fetchSentenceMistakes,
	sentenceMistakeHref,
	sentenceMistakeExerciseLabel,
	sentenceUnavailableReason,
	type SentenceMistakesData,
} from "../../../../../lib/sentence-mistakes";
import { LearningError, LearningPager } from "../learn-controls";

export function SentenceMistakes({ revision }: { revision: number }) {
	const copy = useReviewCopy();
	const { t } = copy;
	const { id: accountId, request } = useAppAccount();
	const [page, setPage] = useState(1),
		[retry, setRetry] = useState(0);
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
				if (!controller.signal.aborted)
					setState({
						owner: accountId,
						error: mapMistakesError(error, t("smLoadFailed"), copy),
					});
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [request, accountId, page, revision, retry, copy, t]);
	const data = state?.owner === accountId ? state.data : undefined;
	const pagerLabels = usePagerLabels(data?.pagination.page ?? 1, Math.max(1, data?.pagination.totalPages ?? 1));
	return (
		<section
			className="sentence-mistakes"
			aria-labelledby="sentence-mistakes-heading"
			aria-busy={loading}
		>
			<h2 id="sentence-mistakes-heading">{t("smTitle")}</h2>
			<p>
				{t("smIntro")}
			</p>
			{loading && <p role="status">{t("smLoading")}</p>}
			{state?.owner === accountId && state.error && (
				<LearningError
					message={state.error}
					retry={() => setRetry((v) => v + 1)}
				/>
			)}
			{data && (
				<>
					<p role="status">
						{t("smCounts", { unresolved: data.counts.unresolved, resolved: data.counts.resolved, unavailable: data.counts.unavailable })}
					</p>
					{data.pagination.total === 0 && (
						<p>{t("smEmpty")}</p>
					)}
					<div className="mistakes-list">
						{data.items.map((item) => {
							const href = sentenceMistakeHref(item);
							return (
								<article
									key={`${item.unitId}:${item.contentVersion}`}
									className={`mistakes-card${item.available ? "" : " sentence-mistake-unavailable"}`}
								>
									<div className="mistakes-card-body">
										<h3 className="sentence-mistake-title" title={item.title} lang="vi">
											{item.title}
										</h3>
										<p className="sentence-mistake-topic" lang="vi">{item.topicName}</p>
										<p>{sentenceMistakeExerciseLabel(item.exerciseTypes, copy)}</p>
										<small className="sentence-mistake-version">
											{t("smVersion", { version: item.contentVersion })}
										</small>
										<p>
											{!item.available
												? t("smUnavailable")
												: item.resolved
													? t("smResolved")
													: t("smNeedsMore")}
										</p>
										<p>
											{t("smMissLine", { misses: item.misses, attempts: item.attempts, date: formatMistakeDate(item.lastWrongAt, undefined, copy) })}
										</p>
										{href ? (
											<Button asChild>
												<AppLink href={href}>{t("smPracticeAgain")}</AppLink>
											</Button>
										) : (
											<p>{sentenceUnavailableReason(item.unavailableReason, copy)}</p>
										)}
									</div>
								</article>
							);
						})}
					</div>
					<LearningPager
						page={data.pagination.page}
						pages={Math.max(1, data.pagination.totalPages)}
						busy={loading}
						change={setPage}
						labels={pagerLabels}
					/>
					<p>
						{t("smPageTotal", { page: data.pagination.page, pages: Math.max(1, data.pagination.totalPages), total: data.pagination.total })}
					</p>
				</>
			)}
		</section>
	);
}

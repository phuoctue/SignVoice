"use client";

import { useEffect, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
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
						error: mapMistakesError(
							error,
							"Chưa tải được lỗi câu. Hãy thử lại.",
						),
					});
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [request, accountId, page, revision, retry]);
	const data = state?.owner === accountId ? state.data : undefined;
	return (
		<section
			className="sentence-mistakes"
			aria-labelledby="sentence-mistakes-heading"
			aria-busy={loading}
		>
			<h2 id="sentence-mistakes-heading">Lỗi câu · 7 ngày</h2>
			<p>
				Chỉ gồm đáp án do máy chủ chấm trong 7 ngày gần nhất. Các lượt cũ tự hết
				hạn; đây không phải lịch sử đầy đủ.
			</p>
			{loading && <p role="status">Đang tải lỗi câu…</p>}
			{state?.owner === accountId && state.error && (
				<LearningError
					message={state.error}
					retry={() => setRetry((v) => v + 1)}
				/>
			)}
			{data && (
				<>
					<p role="status">
						{data.counts.unresolved} câu cần ôn · {data.counts.resolved} đã khắc
						phục · {data.counts.unavailable} không còn khả dụng
					</p>
					{data.pagination.total === 0 && (
						<p>Chưa có lỗi câu trong 7 ngày gần nhất.</p>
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
										<h3 className="sentence-mistake-title" title={item.title}>
											{item.title}
										</h3>
										<p className="sentence-mistake-topic">{item.topicName}</p>
										<p>{sentenceMistakeExerciseLabel(item.exerciseTypes)}</p>
										<small className="sentence-mistake-version">
											Phiên bản {item.contentVersion}
										</small>
										<p>
											{!item.available
												? "Không còn khả dụng"
												: item.resolved
													? "Đã khắc phục"
													: "Cần ôn thêm"}
										</p>
										<p>
											Sai {item.misses}/{item.attempts} lượt · Sai gần nhất:{" "}
											{formatMistakeDate(item.lastWrongAt)}
										</p>
										{href ? (
											<Button asChild>
												<AppLink href={href}>Luyện lại câu</AppLink>
											</Button>
										) : (
											<p>{sentenceUnavailableReason(item.unavailableReason)}</p>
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
					/>
					<p>
						Trang {data.pagination.page}/
						{Math.max(1, data.pagination.totalPages)} · {data.pagination.total}{" "}
						mục câu
					</p>
				</>
			)}
		</section>
	);
}

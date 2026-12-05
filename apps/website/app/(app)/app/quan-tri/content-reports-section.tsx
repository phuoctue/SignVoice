"use client";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import { useEffect, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import {
	type ContentReport,
	contentReportReasons,
	contentReportStatuses,
	decodeContentReports,
  readReportQuery, reportReturnUrl,
} from "../../../../lib/content-reports";
import "./scoring-reports.css";
import "./content-reports.css";
export function ContentReportsSection({
	counts,
	onUpdated,
}: {
	counts?: {
		open: number;
		inReview: number;
		resolved: number;
		rejected: number;
	};
	onUpdated?: () => void;
}) {
	const { request } = useAppAccount();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(() => ({...readReportQuery(searchParams), revision: 0}));
  useEffect(() => {
    const restored = readReportQuery(searchParams);
    setQuery(q => q.status === restored.status && q.search === restored.search && q.page === restored.page ? q : {...restored, revision: q.revision});
  }, [searchParams]);
  function updateQuery(next: typeof query) {
    window.history.replaceState(null, '', reportReturnUrl(window.location.href, next));
    setQuery(next);
  }
	const [data, setData] = useState<ReturnType<typeof decodeContentReports>>();
	const [busy, setBusy] = useState(false),
		[error, setError] = useState("");
	const [selected, setSelected] = useState<ContentReport>(),
		[note, setNote] = useState("");
	useEffect(() => {
		const controller = new AbortController();
		setBusy(true);
		setError("");
		setData(undefined);
		setSelected(undefined);
		const params = new URLSearchParams({
			page: String(query.page),
			search: query.search,
			...(query.status ? { status: query.status } : {}),
		});
		request(`/api/v1/staff/reports?${params}`, decodeContentReports, {
			signal: controller.signal,
		})
			.then((value) => {
				if (!controller.signal.aborted) setData(value);
			})
			.catch(() => {
				if (!controller.signal.aborted)
					setError("Chưa tải được báo cáo. Hãy thử lại.");
			})
			.finally(() => {
				if (!controller.signal.aborted) setBusy(false);
			});
		return () => controller.abort();
	}, [request, query]);
	async function handle(status: string) {
		if (!selected) return;
		setBusy(true);
		setError("");
		try {
			await request(
				`/api/v1/staff/reports/${selected._id}`,
				(raw) =>
					raw && typeof raw === "object" && "_id" in raw ? true : undefined,
				{
					method: "PATCH",
					body: {
						status,
						expectedStatus: selected.status,
						resolutionNote: note,
					},
				},
			);
			setQuery((q) => ({ ...q, revision: q.revision + 1 }));
			onUpdated?.();
		} catch {
			setError(
				"Chưa lưu được. Báo cáo có thể đã đổi trạng thái; làm mới để kiểm tra rồi thử lại.",
			);
			setBusy(false);
		}
	}
	return (
		<section
			className="qt-panel-card scoring-reports content-reports"
			aria-labelledby="content-reports-title"
			aria-busy={busy}
		>
			<header className="qt-panel-head">
				<h2 id="content-reports-title">Báo cáo nội dung</h2>
				<button
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={busy}
					onClick={() => setQuery((q) => ({ ...q, revision: q.revision + 1 }))}
				>
					Làm mới / Thử lại
				</button>
			</header>
			{counts && (
				<p>
					Chưa xử lý: {counts.open} · Đang xử lý: {counts.inReview} · Đã xử lý:{" "}
					{counts.resolved} · Bỏ qua: {counts.rejected}
				</p>
			)}
			<fieldset
				className="scoring-status"
				aria-label="Trạng thái báo cáo nội dung"
			>
				{Object.entries({ "": "Tất cả", ...contentReportStatuses }).map(
					([value, label]) => (
						<button
							type="button"
							key={value}
							className="qt-chip"
							disabled={busy}
							aria-pressed={query.status === value}
							onClick={() =>
								updateQuery({ ...query, page: 1, status: value })
							}
						>
							{label}
						</button>
					),
				)}
			</fieldset>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					const form = new FormData(e.currentTarget);
					updateQuery({
						...query,
						page: 1,
						search: String(form.get("search") ?? ""),
					});
				}}
			>
				<label>
					Tìm theo mục từ
					<input key={query.search} defaultValue={query.search} name="search" maxLength={100} type="search" />
				</label>
				<button className="qt-btn qt-btn-outline" type="submit" disabled={busy}>
					Tìm
				</button>
			</form>
			{error && <p role="alert">{error}</p>}
			{busy && <p role="status">Đang tải…</p>}
			{data?.items.length === 0 && (
				<p role="status">Chưa có báo cáo phù hợp.</p>
			)}
			{data?.items.map((item) => (
				<article className="content-report-card" key={item._id}>
					<strong>{item.entryTitle}</strong>
					<p>
						{contentReportStatuses[item.status]} ·{" "}
						{contentReportReasons[item.reason]}
					</p>
					<p>Người gửi: {item.reporter.displayName}</p>
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						onClick={() => {
							setSelected(item);
							setNote(item.resolutionNote);
						}}
					>
						Xem chi tiết
					</button>
				</article>
			))}
			{selected && (
				<section className="content-report-card" aria-label="Chi tiết báo cáo">
					<h3>{selected.entryTitle}</h3>
					<p>
						{contentReportReasons[selected.reason]}:{" "}
						{selected.description || "Không có mô tả thêm."}
					</p>
					<p>Người gửi: {selected.reporter.displayName}</p>
					<p>
						Người xử lý: {selected.handlerName || "Chưa có"}
						{selected.handledAt
							? ` · ${new Date(selected.handledAt).toLocaleString("vi-VN")}`
							: ""}
					</p>
					{!selected.entryDeleted && (
						<>
							<a
								className="qt-btn qt-btn-outline"
								href={`/app/tu-dien/${selected.entryId}?from=${encodeURIComponent(reportReturnUrl('/app/quan-tri', query))}`}
							>
								Xem mục từ liên quan
							</a>
							<Link
								className="qt-btn qt-btn-outline"
								href={`/app/quan-tri/noi-dung/${selected.entryId}`}
							>
								Sửa / ẩn mục từ
							</Link>
						</>
					)}
					<p>Xử lý báo cáo không tự ẩn mục từ.</p>
					{["OPEN", "IN_REVIEW"].includes(selected.status) ? (
						<>
							<label>
								Ghi chú xử lý (bắt buộc khi hoàn tất hoặc bỏ qua)
								<textarea
									maxLength={1000}
									value={note}
									disabled={busy}
									onChange={(e) => setNote(e.target.value)}
								/>
							</label>
							<div className="scoring-footer">
								{selected.status === "OPEN" && (
									<button
										className="qt-btn qt-btn-outline"
										type="button"
										disabled={busy}
										onClick={() => void handle("IN_REVIEW")}
									>
										Đang xử lý
									</button>
								)}
								<button
									className="qt-btn qt-btn-outline"
									type="button"
									disabled={busy || !note.trim()}
									onClick={() => void handle("RESOLVED")}
								>
									Đã xử lý
								</button>
								<button
									className="qt-btn qt-btn-outline"
									type="button"
									disabled={busy || !note.trim()}
									onClick={() => void handle("REJECTED")}
								>
									Bỏ qua
								</button>
							</div>
						</>
					) : (
						<p>Ghi chú: {selected.resolutionNote}</p>
					)}
				</section>
			)}
			<footer className="scoring-footer">
				<span>
					Trang {query.page} · {data?.total ?? 0} báo cáo
				</span>
				<div>
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy || query.page === 1}
						onClick={() => updateQuery({ ...query, page: query.page - 1 })}
					>
						Trước
					</button>
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy || !data || query.page * 20 >= data.total}
						onClick={() => updateQuery({ ...query, page: query.page + 1 })}
					>
						Sau
					</button>
				</div>
			</footer>
		</section>
	);
}

"use client";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";
import { AppLink as Link } from "../../../../components/app-link";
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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
					setError(adminT("couldnTLoadReportsTryAgain"));
			})
			.finally(() => {
				if (!controller.signal.aborted) setBusy(false);
			});
		return () => controller.abort();
	}, [request, query, adminT]);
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
				adminT("couldnTSaveTheReportSStatusMay"),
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
				<h2 id="content-reports-title">{adminT("contentReport")}</h2>
				<button
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={busy}
					onClick={() => setQuery((q) => ({ ...q, revision: q.revision + 1 }))}
				>
					{adminT("refreshRetry")}</button>
			</header>
			{counts && (
				<p>
					{adminT("pending")}{" "}{counts.open} {" "}{adminT("inProgress")}{" "}{counts.inReview} {" "}{adminT("resolved")}{" "}
					{counts.resolved} {" "}{adminT("dismissed")}{" "}{counts.rejected}
				</p>
			)}
			<fieldset
				className="scoring-status"
				aria-label={adminT("contentReportStatus")}
			>
				{Object.entries({ "": adminT("all"), ...contentReportStatuses }).map(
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
							{adminLabel(label)}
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
					{adminT("searchByEntry")}<input key={query.search} defaultValue={query.search} name="search" maxLength={100} type="search" />
				</label>
				<button className="qt-btn qt-btn-outline" type="submit" disabled={busy}>
					{adminT("search273")}</button>
			</form>
			{error && <p role="alert">{adminLabel(error)}</p>}
			{busy && <p role="status">{adminT("loading")}</p>}
			{data?.items.length === 0 && (
				<p role="status">{adminT("noMatchingReports274")}</p>
			)}
			{data?.items.map((item) => (
				<article className="content-report-card" key={item._id}>
					<strong>{item.entryTitle}</strong>
					<p>
						{adminLabel(contentReportStatuses[item.status])} ·{" "}
						{adminLabel(contentReportReasons[item.reason])}
					</p>
					<p>{adminT("submittedBy")}{" "}{item.reporter.displayName}</p>
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						onClick={() => {
							setSelected(item);
							setNote(item.resolutionNote);
						}}
					>
						{adminT("viewDetails")}</button>
				</article>
			))}
			{selected && (
				<section className="content-report-card" aria-label={adminT("reportDetails")}>
					<h3>{selected.entryTitle}</h3>
					<p>
						{adminLabel(contentReportReasons[selected.reason])}:{" "}
						{selected.description || adminT("noAdditionalDescription")}
					</p>
					<p>{adminT("submittedBy")}{" "}{selected.reporter.displayName}</p>
					<p>
						{adminT("handledBy")}{" "}{selected.handlerName || adminT("noneYet")}
						{selected.handledAt
							? adminT("value281", { v0: String(new Date(selected.handledAt).toLocaleString("vi-VN")) })
							: ""}
					</p>
					{!selected.entryDeleted && (
						<>
							<a
								className="qt-btn qt-btn-outline"
								href={`/app/tu-dien/${selected.entryId}?from=${encodeURIComponent(reportReturnUrl('/app/quan-tri', query))}`}
							>
								{adminT("viewRelatedEntry")}</a>
							<Link
								className="qt-btn qt-btn-outline"
								href={`/app/quan-tri/noi-dung/${selected.entryId}`}
							>
								{adminT("editHideEntry")}</Link>
						</>
					)}
					<p>{adminT("resolvingAReportDoesnTHideTheEntry")}</p>
					{["OPEN", "IN_REVIEW"].includes(selected.status) ? (
						<>
							<label>
								{adminT("resolutionNoteRequiredToResolveOrDismiss")}<textarea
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
										{adminT("inProgress286")}</button>
								)}
								<button
									className="qt-btn qt-btn-outline"
									type="button"
									disabled={busy || !note.trim()}
									onClick={() => void handle("RESOLVED")}
								>
									{adminT("resolved287")}</button>
								<button
									className="qt-btn qt-btn-outline"
									type="button"
									disabled={busy || !note.trim()}
									onClick={() => void handle("REJECTED")}
								>
									{adminT("dismiss")}</button>
							</div>
						</>
					) : (
						<p>{adminT("note")}{" "}{selected.resolutionNote}</p>
					)}
				</section>
			)}
			<footer className="scoring-footer">
				<span>
					{adminT("pageLabel")}{query.page} · {data?.total ?? 0} {" "}{adminT("reports245")}</span>
				<div>
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy || query.page === 1}
						onClick={() => updateQuery({ ...query, page: query.page - 1 })}
					>
						{adminT("previous")}</button>
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy || !data || query.page * 20 >= data.total}
						onClick={() => updateQuery({ ...query, page: query.page + 1 })}
					>
						{adminT("nextLabel")}</button>
				</div>
			</footer>
		</section>
	);
}

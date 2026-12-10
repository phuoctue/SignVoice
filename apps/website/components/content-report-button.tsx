"use client";
import { useRef, useState } from "react";
import { ModalDialog } from "../app/(app)/app/tu-dien/library-controls";
import { contentReportReasons } from "../lib/content-reports";
import { useT } from "../lib/i18n/client";
import { notify } from "../lib/notify";
import { useAppAccount } from "./app-session-guard";
import "../app/(app)/app/quan-tri/content-reports.css";

const reportReasonKeys = {
	INCORRECT_CONTENT: "reportReasonIncorrect",
	INCORRECT_VIDEO: "reportReasonIncorrectVideo",
	INAPPROPRIATE: "reportReasonInappropriate",
	OTHER: "reportReasonOther",
} as const satisfies Record<keyof typeof contentReportReasons, string>;

export function ContentReportButton({ entryId }: { entryId: string }) {
	const t = useT("dictionary");
	const { request } = useAppAccount();
	const trigger = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false),
		[reason, setReason] = useState("INCORRECT_CONTENT"),
		[description, setDescription] = useState("");
	const [busy, setBusy] = useState(false),
		[error, setError] = useState("");
	async function submit(event: React.FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError("");
		try {
			await request(
				"/api/v1/reports",
				(raw) =>
					raw && typeof raw === "object" && "report" in raw ? true : undefined,
				{ method: "POST", body: { entryId, reason, description } },
			);
			notify.success(t("reportSuccess"));
			setOpen(false);
			setDescription("");
		} catch {
			setError(t("reportFailed"));
		} finally {
			setBusy(false);
		}
	}
	return (
		<>
			<button
				ref={trigger}
				type="button"
				className="lib-action-btn"
				onClick={() => {
					setError("");
					setOpen(true);
				}}
			>
				{t("reportButton")}
			</button>
			<ModalDialog
				open={open}
				onClose={() => setOpen(false)}
				canClose={!busy}
				ariaLabel={t("reportButton")}
				returnFocusRef={trigger}
			>
				<form onSubmit={submit} className="content-report-form">
					<h2>{t("reportButton")}</h2>
					<label>
						{t("reportReason")}
						<select
							value={reason}
							onChange={(e) => setReason(e.target.value)}
							disabled={busy}
						>
							{(Object.keys(contentReportReasons) as Array<keyof typeof contentReportReasons>).map((value) => (
								<option value={value} key={value}>
									{t(reportReasonKeys[value])}
								</option>
							))}
						</select>
					</label>
					<label>
						{t("reportDescription")}
						<textarea
							value={description}
							maxLength={1000}
							required={reason === "OTHER"}
							disabled={busy}
							onChange={(e) => setDescription(e.target.value)}
						/>
					</label>
					{error && <p role="alert">{error}</p>}
					<button type="submit" className="lib-action-btn" disabled={busy}>
						{busy ? t("reportSending") : t("reportSubmit")}
					</button>
					<button
						type="button"
						className="lib-action-btn"
						disabled={busy}
						onClick={() => setOpen(false)}
					>
						{t("cancel")}
					</button>
				</form>
			</ModalDialog>
		</>
	);
}

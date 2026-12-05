"use client";
import { useRef, useState } from "react";
import { ModalDialog } from "../app/(app)/app/tu-dien/library-controls";
import { contentReportReasons } from "../lib/content-reports";
import { notify } from "../lib/notify";
import { useAppAccount } from "./app-session-guard";
import "../app/(app)/app/quan-tri/content-reports.css";
export function ContentReportButton({ entryId }: { entryId: string }) {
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
			notify.success("Đã nhận báo cáo nội dung. Cảm ơn bạn!");
			setOpen(false);
			setDescription("");
		} catch {
			setError("Chưa gửi được báo cáo. Vui lòng thử lại.");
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
				Báo cáo nội dung
			</button>
			<ModalDialog
				open={open}
				onClose={() => setOpen(false)}
				canClose={!busy}
				ariaLabel="Báo cáo nội dung"
				returnFocusRef={trigger}
			>
				<form onSubmit={submit} className="content-report-form">
					<h2>Báo cáo nội dung</h2>
					<label>
						Lý do
						<select
							value={reason}
							onChange={(e) => setReason(e.target.value)}
							disabled={busy}
						>
							{Object.entries(contentReportReasons).map(([value, label]) => (
								<option value={value} key={value}>
									{label}
								</option>
							))}
						</select>
					</label>
					<label>
						Mô tả thêm (tối đa 1000 ký tự)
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
						{busy ? "Đang gửi…" : "Gửi báo cáo"}
					</button>
					<button
						type="button"
						className="lib-action-btn"
						disabled={busy}
						onClick={() => setOpen(false)}
					>
						Hủy
					</button>
				</form>
			</ModalDialog>
		</>
	);
}

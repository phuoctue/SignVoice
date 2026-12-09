"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { useRef } from "react";
import { AdminBadge, ModalDialog } from "../admin-ui";
import { formatModerationDate } from "../quan-tri-data";
import {
	type ConflictState,
	editorialStatusMeta,
	mediaRightsMeta,
} from "./content-review-state";
import { ReviewDiffView } from "./review-diff-view";

function intendedActionLabel(
	status: ConflictState["intendedStatus"],
): string {
	switch (status) {
		case "APPROVED":
			return "Duyệt";
		case "CHANGES_REQUESTED":
			return "Yêu cầu sửa";
		default:
			return "Lưu nháp";
	}
}

function checklistCount(checklist: {
	meaning: boolean;
	example: boolean;
	videoMatch: boolean;
	rights: boolean;
}): number {
	return [
		checklist.meaning,
		checklist.example,
		checklist.videoMatch,
		checklist.rights,
	].filter(Boolean).length;
}

export function ReviewConflictDialog({
	conflict,
	onReloadCompare,
	onUseLatest,
	onReapplyDraft,
	onDismiss,
}: {
	conflict: ConflictState | null;
	onReloadCompare: () => void;
	onUseLatest: () => void;
	onReapplyDraft: () => void;
	onDismiss: () => void;
}) {
	const reloadBtnRef = useRef<HTMLButtonElement | null>(null);
	if (!conflict) return null;

	const latest = conflict.latestItem;
	const latestStatus = latest
		? editorialStatusMeta(latest.editorialReview.status)
		: null;
	const latestRights = latest ? mediaRightsMeta(latest.mediaRights.state) : null;
	const draftRights = mediaRightsMeta(conflict.localDraft.mediaRights.state);

	return (
		<ModalDialog
			open={Boolean(conflict)}
			onClose={onDismiss}
			canClose={!conflict.loadingLatest}
			dismissOnBackdrop={false}
			ariaLabel="Có người vừa cập nhật mục này"
			testId="review-conflict-dialog"
			panelClassName="qt-dialog cr-conflict-dialog"
			initialFocusRef={reloadBtnRef}
		>
			<div className="cr-conflict-head">
				<span className="cr-conflict-icon" aria-hidden="true">
					<AlertTriangle size={22} />
				</span>
				<div>
					<h2>Có người vừa cập nhật mục này</h2>
					<p className="cr-conflict-sub">
						Mục <strong>{conflict.word}</strong> đã thay đổi phiên bản trên máy
						chủ kể từ lúc bạn mở (bản bạn đang xem: v
						{conflict.baseItem.editorialReview.version}). Bản nháp cục bộ của bạn
						vẫn được giữ an toàn.
					</p>
				</div>
			</div>

			{conflict.loadingLatest && (
				<div
					className="cr-conflict-loading"
					role="status"
					data-testid="review-conflict-loading"
				>
					<RefreshCw size={16} className="cr-spin" aria-hidden="true" />
					<span>Đang tải phiên bản mới nhất trên máy chủ để so sánh...</span>
				</div>
			)}

			{conflict.latestError && !conflict.loadingLatest && (
				<div
					className="qt-dialog-error"
					role="alert"
					data-testid="review-conflict-error"
				>
					{conflict.latestError}
				</div>
			)}

			{latest && !conflict.loadingLatest && (
				<div className="cr-conflict-compare" data-testid="review-conflict-compare">
					<div className="cr-conflict-grid">
						<div className="cr-conflict-col">
							<div className="cr-conflict-col-head">
								<h3>Bản mới nhất trên máy chủ</h3>
								<div className="cr-card-badges">
									<AdminBadge variant="neutral">
										v{latest.editorialReview.version}
									</AdminBadge>
									{latestStatus && (
										<AdminBadge variant={latestStatus.variant}>
											{latestStatus.label}
										</AdminBadge>
									)}
								</div>
							</div>
							<dl className="cr-conflict-dl">
								<dt>Cập nhật gần nhất</dt>
								<dd>
									{formatModerationDate(
										latest.editorialReview.reviewedAt ?? latest.updatedAt,
									)}
								</dd>
								<dt>Định nghĩa</dt>
								<dd>{latest.definition || "—"}</dd>
								<dt>Ví dụ sử dụng</dt>
								<dd>{latest.usageExample || "—"}</dd>
								<dt>Quyền media</dt>
								<dd>
									{latestRights?.shortLabel}
									{latest.mediaRights.evidenceRef
										? ` · ${latest.mediaRights.evidenceRef}`
										: ""}
								</dd>
								<dt>Checklist</dt>
								<dd>{checklistCount(latest.editorialReview.checklist)}/4 mục</dd>
								<dt>Ghi chú</dt>
								<dd>{latest.editorialReview.note || "—"}</dd>
							</dl>
						</div>

						<div className="cr-conflict-col is-local">
							<div className="cr-conflict-col-head">
								<h3>Bản nháp của bạn</h3>
								<AdminBadge variant="amber">
									Từ v{conflict.baseItem.editorialReview.version}
								</AdminBadge>
							</div>
							<dl className="cr-conflict-dl">
								<dt>Thao tác dự định</dt>
								<dd>{intendedActionLabel(conflict.intendedStatus)}</dd>
								<dt>Định nghĩa</dt>
								<dd>{conflict.localDraft.definition.trim() || "—"}</dd>
								<dt>Ví dụ sử dụng</dt>
								<dd>{conflict.localDraft.usageExample.trim() || "—"}</dd>
								<dt>Quyền media</dt>
								<dd>
									{draftRights.shortLabel}
									{conflict.localDraft.mediaRights.evidenceRef.trim()
										? ` · ${conflict.localDraft.mediaRights.evidenceRef.trim()}`
										: ""}
								</dd>
								<dt>Checklist</dt>
								<dd>{checklistCount(conflict.localDraft.checklist)}/4 mục</dd>
								<dt>Ghi chú</dt>
								<dd>{conflict.localDraft.note.trim() || "—"}</dd>
							</dl>
						</div>
					</div>

					<ReviewDiffView
						label="Định nghĩa (Máy chủ → Bản nháp của bạn)"
						before={latest.definition}
						after={conflict.localDraft.definition}
						testId="review-conflict-diff-definition"
					/>
					<ReviewDiffView
						label="Ví dụ (Máy chủ → Bản nháp của bạn)"
						before={latest.usageExample}
						after={conflict.localDraft.usageExample}
						testId="review-conflict-diff-example"
					/>
				</div>
			)}

			<div className="qt-dialog-actions cr-conflict-actions">
				<button
					ref={reloadBtnRef}
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={conflict.loadingLatest}
					onClick={onReloadCompare}
					data-testid="review-conflict-reload-btn"
				>
					<RefreshCw size={15} aria-hidden="true" />
					<span>Tải lại & so sánh</span>
				</button>

				<button
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={conflict.loadingLatest}
					onClick={onUseLatest}
					data-testid="review-conflict-discard-btn"
				>
					Dùng bản mới nhất (bỏ nháp)
				</button>

				<button
					type="button"
					className="qt-btn qt-btn-primary"
					disabled={conflict.loadingLatest || !latest}
					onClick={onReapplyDraft}
					data-testid="review-conflict-reapply-btn"
				>
					Giữ bản nháp trên v{latest?.editorialReview.version ?? "?"}
				</button>
			</div>
		</ModalDialog>
	);
}

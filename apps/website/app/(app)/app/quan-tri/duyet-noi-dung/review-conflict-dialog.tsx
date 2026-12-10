"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
			ariaLabel={adminT("someoneJustUpdatedThisEntry")}
			testId="review-conflict-dialog"
			panelClassName="qt-dialog cr-conflict-dialog"
			initialFocusRef={reloadBtnRef}
		>
			<div className="cr-conflict-head">
				<span className="cr-conflict-icon" aria-hidden="true">
					<AlertTriangle size={22} />
				</span>
				<div>
					<h2>{adminT("someoneJustUpdatedThisEntry")}</h2>
					<p className="cr-conflict-sub">
						{adminT("entry")}{" "}<strong>{conflict.word}</strong> {" "}{adminT("hasChangedOnTheServerSinceYouOpened")}{conflict.baseItem.editorialReview.version}{adminT("yourLocalDraftIsSafelyKept")}</p>
				</div>
			</div>

			{conflict.loadingLatest && (
				<div
					className="cr-conflict-loading"
					role="status"
					data-testid="review-conflict-loading"
				>
					<RefreshCw size={16} className="cr-spin" aria-hidden="true" />
					<span>{adminT("loadingTheLatestServerVersionToCompare")}</span>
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
								<h3>{adminT("latestServerVersion")}</h3>
								<div className="cr-card-badges">
									<AdminBadge variant="neutral">
										v{latest.editorialReview.version}
									</AdminBadge>
									{latestStatus && (
										<AdminBadge variant={latestStatus.variant}>
											{adminLabel(latestStatus.label)}
										</AdminBadge>
									)}
								</div>
							</div>
							<dl className="cr-conflict-dl">
								<dt>{adminT("recentlyUpdated")}</dt>
								<dd>
									{formatModerationDate(
										latest.editorialReview.reviewedAt ?? latest.updatedAt,
									)}
								</dd>
								<dt>{adminT("definition")}</dt>
								<dd>{latest.definition || "—"}</dd>
								<dt>{adminT("usageExample")}</dt>
								<dd>{latest.usageExample || "—"}</dd>
								<dt>{adminT("mediaRights")}</dt>
								<dd>
									{latestRights?.shortLabel}
									{latest.mediaRights.evidenceRef
										? adminT("value281", { v0: String(latest.mediaRights.evidenceRef) })
										: ""}
								</dd>
								<dt>Checklist</dt>
								<dd>{checklistCount(latest.editorialReview.checklist)}{adminT("4Items")}</dd>
								<dt>{adminT("notes")}</dt>
								<dd>{latest.editorialReview.note || "—"}</dd>
							</dl>
						</div>

						<div className="cr-conflict-col is-local">
							<div className="cr-conflict-col-head">
								<h3>{adminT("yourDraft")}</h3>
								<AdminBadge variant="amber">
									{adminT("fromV")}{conflict.baseItem.editorialReview.version}
								</AdminBadge>
							</div>
							<dl className="cr-conflict-dl">
								<dt>{adminT("intendedAction")}</dt>
								<dd>{intendedActionLabel(conflict.intendedStatus)}</dd>
								<dt>{adminT("definition")}</dt>
								<dd>{conflict.localDraft.definition.trim() || "—"}</dd>
								<dt>{adminT("usageExample")}</dt>
								<dd>{conflict.localDraft.usageExample.trim() || "—"}</dd>
								<dt>{adminT("mediaRights")}</dt>
								<dd>
									{draftRights.shortLabel}
									{conflict.localDraft.mediaRights.evidenceRef.trim()
										? adminT("value281", { v0: String(conflict.localDraft.mediaRights.evidenceRef.trim()) })
										: ""}
								</dd>
								<dt>Checklist</dt>
								<dd>{checklistCount(conflict.localDraft.checklist)}{adminT("4Items")}</dd>
								<dt>{adminT("notes")}</dt>
								<dd>{conflict.localDraft.note.trim() || "—"}</dd>
							</dl>
						</div>
					</div>

					<ReviewDiffView
						label={adminT("definitionServerYourDraft")}
						before={latest.definition}
						after={conflict.localDraft.definition}
						testId="review-conflict-diff-definition"
					/>
					<ReviewDiffView
						label={adminT("exampleServerYourDraft")}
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
					<span>{adminT("reloadCompare")}</span>
				</button>

				<button
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={conflict.loadingLatest}
					onClick={onUseLatest}
					data-testid="review-conflict-discard-btn"
				>
					{adminT("useLatestDiscardDraft")}</button>

				<button
					type="button"
					className="qt-btn qt-btn-primary"
					disabled={conflict.loadingLatest || !latest}
					onClick={onReapplyDraft}
					data-testid="review-conflict-reapply-btn"
				>
					{adminT("keepDraftOnV")}{latest?.editorialReview.version ?? "?"}
				</button>
			</div>
		</ModalDialog>
	);
}

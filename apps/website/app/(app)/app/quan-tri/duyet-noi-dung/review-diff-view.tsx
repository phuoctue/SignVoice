"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

import { RotateCcw } from "lucide-react";
import { computeTextDiff } from "../../../../../lib/content-review-api";

export function ReviewDiffView({
	label,
	before,
	after,
	testId,
}: {
	label: string;
	before: string;
	after: string;
	testId?: string;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	if (before.trim() === after.trim()) return null;
	const segments = computeTextDiff(before, after);
	return (
		<div className="cr-diff-box" data-testid={testId}>
			<div className="cr-diff-head">
				<span className="cr-diff-title">{adminT("compareChanges")}{" "}{adminLabel(label)}</span>
				<span className="cr-diff-legend" aria-hidden="true">
					<span className="cr-diff-pill is-remove">{adminT("previousVersion")}</span>
					<span className="cr-diff-pill is-add">{adminT("newVersion")}</span>
				</span>
			</div>
			<p className="cr-diff-content">
				{segments.map((segment, index) => {
					const key = `${index}-${segment.type}`;
					if (segment.type === "remove") {
						return (
							<del key={key} className="cr-diff-remove">
								<span className="sr-only">{adminT("removed")}{" "}</span>
								<span lang="vi">{segment.text}</span>
							</del>
						);
					}
					if (segment.type === "add") {
						return (
							<ins key={key} className="cr-diff-add">
								<span className="sr-only">{adminT("added566")}{" "}</span>
								<span lang="vi">{segment.text}</span>
							</ins>
						);
					}
					return <span key={key}><span lang="vi">{segment.text}</span></span>;
				})}
			</p>
		</div>
	);
}

export function ReviewDiffSummary({
	originalDefinition,
	draftDefinition,
	originalUsageExample,
	draftUsageExample,
	canEdit,
	onResetText,
}: {
	originalDefinition: string;
	draftDefinition: string;
	originalUsageExample: string;
	draftUsageExample: string;
	canEdit: boolean;
	onResetText: () => void;
}) {
	const { t: adminT } = useAdminCopy();
	const defChanged = originalDefinition.trim() !== draftDefinition.trim();
	const exChanged = originalUsageExample.trim() !== draftUsageExample.trim();
	if (!defChanged && !exChanged) return null;

	return (
		<section
			className="cr-diff-panel"
			aria-label={adminT("compareYourEditsWithTheCurrentText")}
			data-testid="review-diff-panel"
		>
			<div className="cr-diff-panel-head">
				<h3>{adminT("changesFromCurrentVersion")}</h3>
				{canEdit && (
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={onResetText}
						data-testid="review-reset-text-btn"
					>
						<RotateCcw size={14} aria-hidden="true" />
						<span>{adminT("restoreOriginal")}</span>
					</button>
				)}
			</div>
			{defChanged && (
				<ReviewDiffView
					label={adminT("definition")}
					before={originalDefinition}
					after={draftDefinition}
					testId="review-diff-definition"
				/>
			)}
			{exChanged && (
				<ReviewDiffView
					label={adminT("usageExample")}
					before={originalUsageExample}
					after={draftUsageExample}
					testId="review-diff-example"
				/>
			)}
		</section>
	);
}

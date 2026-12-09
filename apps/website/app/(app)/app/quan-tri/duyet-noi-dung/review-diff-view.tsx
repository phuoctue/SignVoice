"use client";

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
	if (before.trim() === after.trim()) return null;
	const segments = computeTextDiff(before, after);
	return (
		<div className="cr-diff-box" data-testid={testId}>
			<div className="cr-diff-head">
				<span className="cr-diff-title">So sánh thay đổi · {label}</span>
				<span className="cr-diff-legend" aria-hidden="true">
					<span className="cr-diff-pill is-remove">- Bản cũ</span>
					<span className="cr-diff-pill is-add">+ Bản mới</span>
				</span>
			</div>
			<p className="cr-diff-content">
				{segments.map((segment, index) => {
					const key = `${index}-${segment.type}`;
					if (segment.type === "remove") {
						return (
							<del key={key} className="cr-diff-remove">
								<span className="sr-only">Đã bỏ: </span>
								{segment.text}
							</del>
						);
					}
					if (segment.type === "add") {
						return (
							<ins key={key} className="cr-diff-add">
								<span className="sr-only">Đã thêm: </span>
								{segment.text}
							</ins>
						);
					}
					return <span key={key}>{segment.text}</span>;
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
	const defChanged = originalDefinition.trim() !== draftDefinition.trim();
	const exChanged = originalUsageExample.trim() !== draftUsageExample.trim();
	if (!defChanged && !exChanged) return null;

	return (
		<section
			className="cr-diff-panel"
			aria-label="So sánh văn bản đang sửa với bản hiện tại"
			data-testid="review-diff-panel"
		>
			<div className="cr-diff-panel-head">
				<h3>Thay đổi so với bản hiện tại</h3>
				{canEdit && (
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={onResetText}
						data-testid="review-reset-text-btn"
					>
						<RotateCcw size={14} aria-hidden="true" />
						<span>Khôi phục gốc</span>
					</button>
				)}
			</div>
			{defChanged && (
				<ReviewDiffView
					label="Định nghĩa"
					before={originalDefinition}
					after={draftDefinition}
					testId="review-diff-definition"
				/>
			)}
			{exChanged && (
				<ReviewDiffView
					label="Ví dụ sử dụng"
					before={originalUsageExample}
					after={draftUsageExample}
					testId="review-diff-example"
				/>
			)}
		</section>
	);
}

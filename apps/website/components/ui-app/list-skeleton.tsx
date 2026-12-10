"use client";
import { useT } from "../../lib/i18n/client";

export function ListSkeleton({
	variant = "rows",
	count = 4,
	label,
}: {
	variant?: "rows" | "cards" | "stats";
	count?: number;
	label?: string;
}) {
	const t = useT("app");
	const loadingLabel = label ?? t("loading");
	const items = Array.from({ length: count }, (_, index) => index);
	const status = loadingLabel ? (
		<span className="sr-only" role="status">
			{loadingLabel}
		</span>
	) : null;
	if (variant === "stats") {
		return (
			<div>
				{status}
				<div className="app-skeleton-stats" aria-hidden="true">
					{items.map((item) => (
						<div key={item} className="app-skeleton-card app-skeleton-stat">
							<span className="app-skeleton-line app-skeleton-icon" />
							<span className="app-skeleton-line app-skeleton-num" />
							<span className="app-skeleton-line app-skeleton-short" />
						</div>
					))}
				</div>
			</div>
		);
	}
	if (variant === "cards") {
		return (
			<div>
				{status}
				<div className="app-skeleton-grid" aria-hidden="true">
					{items.map((item) => (
						<div key={item} className="app-skeleton-card">
							<span className="app-skeleton-line app-skeleton-title" />
							<span className="app-skeleton-line app-skeleton-mid" />
							<span className="app-skeleton-line app-skeleton-short" />
						</div>
					))}
				</div>
			</div>
		);
	}
	return (
		<div>
			{status}
			<div className="app-skeleton-list" aria-hidden="true">
				{items.map((item) => (
					<div key={item} className="app-skeleton-card app-skeleton-row">
						<span className="app-skeleton-line app-skeleton-title" />
						<span className="app-skeleton-line app-skeleton-mid" />
					</div>
				))}
			</div>
		</div>
	);
}

"use client";
import {
	BookMarked,
	BookOpen,
	ChartNoAxesCombined,
	Compass,
	LibraryBig,
	ScrollText,
} from "lucide-react";
import type { ReactNode } from "react";
import {
	learningHistoryRoute,
	learningInsightsRoute,
	mistakesNotebookRoute,
	signCollectionsRoute,
	studyingRoute,
} from "../lib/app-routes";
import { useT } from "../lib/i18n/client";
import { AppLink } from "./app-link";
import { CollectionRequestsBadge } from "./navigation-counts";

function Tab({
	href,
	pending,
	selected,
	children,
}: {
	href: string;
	pending: boolean;
	selected: boolean;
	children: ReactNode;
}) {
	return pending ? (
		<span aria-current={selected ? "page" : undefined}>{children}</span>
	) : (
		<AppLink href={href} aria-current={selected ? "page" : undefined}>
			{children}
		</AppLink>
	);
}

const tabs = [
	{ label: "learnTabExplore", href: "/app/tu-dien", Icon: Compass },
	{ label: "studying", href: studyingRoute.next, Icon: BookOpen },
	{ label: "collections", href: signCollectionsRoute.next, Icon: LibraryBig },
	{
		label: "learnTabProgress",
		href: learningInsightsRoute.next,
		Icon: ChartNoAxesCombined,
	},
	{
		label: "learningHistory",
		href: learningHistoryRoute.next,
		Icon: ScrollText,
	},
	{
		label: "mistakes",
		href: mistakesNotebookRoute.next,
		Icon: BookMarked,
	},
] as const satisfies ReadonlyArray<{ label: string; href: string; Icon: unknown }>;

export function LearningTabs({
	selected,
	mobileSecondary = false,
	pending = false,
}: {
	selected: number;
	mobileSecondary?: boolean;
	pending?: boolean;
}) {
	const t = useT("app");
	const links = tabs.map(({ label, href, Icon }, index) => (
		<Tab key={href} href={href} pending={pending} selected={index === selected}>
			<Icon strokeWidth={1.85} aria-hidden="true" />
			{t(label)}
			{href === signCollectionsRoute.next && <CollectionRequestsBadge />}
		</Tab>
	));
	return (
		<>
			<nav className="hub-tabs" aria-label={t("learnTabsNav")}>
				{links}
			</nav>
			{mobileSecondary && (
				<nav className="hub-secondary-tabs" aria-label={t("learnTabsTracking")}>
					{links.slice(3)}
				</nav>
			)}
		</>
	);
}

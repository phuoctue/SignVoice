"use client";
import {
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
	signCollectionsRoute,
	studyingRoute,
} from "../lib/app-routes";
import { AppLink } from "./app-link";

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
	{ id: "explore", label: "Khám phá", href: "/app/tu-dien", Icon: Compass },
	{ id: "studying", label: "Đang học", href: studyingRoute.next, Icon: BookOpen },
	{ id: "collections", label: "Bộ sưu tập", href: signCollectionsRoute.next, Icon: LibraryBig },
	{
		id: "progress",
		label: "Tiến độ",
		href: learningInsightsRoute.next,
		Icon: ChartNoAxesCombined,
	},
	{
		id: "history",
		label: "Lịch sử học tập",
		href: learningHistoryRoute.next,
		Icon: ScrollText,
	},
] as const;

/** Screens in another locale pass translated labels; callers without them keep the Vietnamese defaults. */
export type LearningTabLabels = Record<(typeof tabs)[number]["id"] | "nav" | "secondary", string>;

export function LearningTabs({
	selected,
	mobileSecondary = false,
	pending = false,
	labels,
}: {
	selected: number;
	mobileSecondary?: boolean;
	pending?: boolean;
	labels?: LearningTabLabels;
}) {
	const links = tabs.map(({ id, label, href, Icon }, index) => (
		<Tab key={href} href={href} pending={pending} selected={index === selected}>
			<Icon strokeWidth={1.85} aria-hidden="true" />
			{labels?.[id] ?? label}
		</Tab>
	));
	return (
		<>
			<nav className="hub-tabs" aria-label={labels?.nav ?? "Trung tâm học"}>
				{links}
			</nav>
			{mobileSecondary && (
				<nav className="hub-secondary-tabs" aria-label={labels?.secondary ?? "Theo dõi học tập"}>
					{links.slice(3)}
				</nav>
			)}
		</>
	);
}

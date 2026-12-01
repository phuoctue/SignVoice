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
	{ label: "Khám phá", href: "/app/tu-dien", Icon: Compass },
	{ label: "Đang học", href: studyingRoute.next, Icon: BookOpen },
	{ label: "Bộ sưu tập", href: signCollectionsRoute.next, Icon: LibraryBig },
	{
		label: "Tiến độ",
		href: learningInsightsRoute.next,
		Icon: ChartNoAxesCombined,
	},
	{
		label: "Lịch sử học tập",
		href: learningHistoryRoute.next,
		Icon: ScrollText,
	},
] as const;

export function LearningTabs({
	selected,
	mobileSecondary = false,
	pending = false,
}: {
	selected: number;
	mobileSecondary?: boolean;
	pending?: boolean;
}) {
	const links = tabs.map(({ label, href, Icon }, index) => (
		<Tab key={href} href={href} pending={pending} selected={index === selected}>
			<Icon strokeWidth={1.85} aria-hidden="true" />
			{label}
		</Tab>
	));
	return (
		<>
			<nav className="hub-tabs" aria-label="Trung tâm học">
				{links}
			</nav>
			{mobileSecondary && (
				<nav className="hub-secondary-tabs" aria-label="Theo dõi học tập">
					{links.slice(3)}
				</nav>
			)}
		</>
	);
}

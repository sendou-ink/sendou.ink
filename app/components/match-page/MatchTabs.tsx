import {
	BarChart3,
	CalendarClock,
	Key,
	NotebookPen,
	ScrollText,
	Tally5,
	Trophy,
	Users,
} from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";
import { useSearchParam } from "~/modules/search-params/hooks";
import { invariant } from "~/utils/invariant";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanels,
	SendouTabs,
} from "../elements/Tabs";
import styles from "./MatchTabs.module.css";
import { matchPageSearchParams } from "./match-page-search-params";

type MatchTabsKey = (typeof TAB_KEYS)[keyof typeof TAB_KEYS];
interface MatchTabsProps {
	/** the tabs' panels, in the order of `tabs` as they are swiped between on narrow screens */
	children: React.ReactNode;
	tabs: Array<MatchTabsKey>;
	/** tabs showing a warning-colored alert icon */
	alertTabs?: Array<MatchTabsKey>;
	/** the tab opened without one in the URL; the first one otherwise */
	defaultTab?: MatchTabsKey;
}

export const TAB_KEYS = {
	ROSTERS: "rosters",
	SCHEDULE: "schedule",
	ACTION: "action",
	NOTES: "notes",
	RESULT: "result",
	STATS: "stats",
	LEADERBOARD: "leaderboard",
	ADMIN: "admin",
} as const;

const TAB_ICONS: Record<MatchTabsKey, React.ReactNode> = {
	rosters: <Users />,
	schedule: <CalendarClock />,
	action: <Tally5 />,
	notes: <NotebookPen />,
	result: <ScrollText />,
	stats: <BarChart3 />,
	leaderboard: <Trophy />,
	admin: <Key />,
};

const TAB_TRANSLATION_KEYS = {
	rosters: "q:match.tabs.rosters",
	schedule: "q:match.tabs.schedule",
	action: "q:match.tabs.action",
	notes: "q:match.tabs.notes",
	result: "q:match.tabs.result",
	stats: "q:match.tabs.stats",
	leaderboard: "common:pages.leaderboards",
	admin: "common:pages.admin",
} as const;

export function MatchTabs({
	children,
	tabs,
	alertTabs,
	defaultTab,
}: MatchTabsProps) {
	const { t } = useTranslation(["q", "common"]);
	const [tabParam, setTab] = useSearchParam(matchPageSearchParams, "tab");

	const currentTab =
		tabs.find((tab) => tabParam === tab) ??
		tabs.find((tab) => tab === defaultTab) ??
		tabs.at(0);
	invariant(currentTab);

	return (
		<div className={styles.root}>
			<SendouTabs
				selectedKey={currentTab}
				onSelectionChange={(key) => setTab(key as MatchTabsKey)}
				disappearing={false}
				padded={false}
				swipeable
			>
				<SendouTabList>
					{tabs.map((tab) => (
						<SendouTab
							key={tab}
							id={tab}
							icon={TAB_ICONS[tab]}
							alert={alertTabs?.includes(tab)}
						>
							{t(TAB_TRANSLATION_KEYS[tab])}
						</SendouTab>
					))}
				</SendouTabList>

				<SendouTabPanels>{children}</SendouTabPanels>
			</SendouTabs>
		</div>
	);
}

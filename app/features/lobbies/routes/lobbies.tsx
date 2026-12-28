import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { CalendarClock, History, Play } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { lobbiesPage, navIconUrl } from "~/utils/urls";
import * as queries from "../api/lobby-queries";
import { LobbyCard } from "../components/LobbyCard";
import {
	LOBBIES_CHANNEL,
	LOBBY_INDEX_TABS,
	type LobbyIndexTab,
} from "../lobbies-constants";
import { lobbiesSearchParams } from "../lobbies-search-params";
import styles from "./lobbies.module.css";

export const route = defineFileRoute("/lobbies", {
	preload: () => {
		void queries.lobbies();
	},
});

const TAB_ICONS: Record<LobbyIndexTab, () => JSX.Element> = {
	running: () => <Play />,
	upcoming: () => <CalendarClock />,
	ended: () => <History />,
};

export const handle: SendouRouteHandle = {
	i18n: ["lobbies"],
	breadcrumb: () => ({
		imgPath: navIconUrl("lobbies"),
		href: lobbiesPage(),
		type: "IMAGE",
	}),
};

export default function LobbiesPage() {
	const { t } = useTranslation(["lobbies"]);
	const data = createLiveData(queries.lobbies);
	const [tabFromUrl, setTab] = useSearchParam(lobbiesSearchParams, "tab");
	useEventsTopic(() => LOBBIES_CHANNEL);
	useLiveQueries([queries.lobbies.key]);

	useMetaTags(() => ({
		title: "Lobbies",
		description:
			"Play 8s: sign up, check in and play best-ofs with teams reshuffled after every set.",
		image: ogPageImage("lobbies"),
	}));

	const lobbiesOf = (tab: LobbyIndexTab) => data()[tab];
	const emptyText = (tab: LobbyIndexTab) => {
		switch (tab) {
			case "running":
				return t("lobbies:index.empty.running");
			case "upcoming":
				return t("lobbies:index.empty.upcoming");
			case "ended":
				return t("lobbies:index.empty.ended");
		}
	};

	const selectedTab = () =>
		tabFromUrl() ??
		LOBBY_INDEX_TABS.find(
			(candidate) =>
				candidate !== "ended" &&
				lobbiesOf(candidate).some((lobby) => lobby.viewerStatus),
		) ??
		LOBBY_INDEX_TABS.find((candidate) => lobbiesOf(candidate).length > 0) ??
		"running";

	return (
		<Main>
			<SendouTabs
				selectedKey={selectedTab()}
				onSelectionChange={(key) => setTab(key as LobbyIndexTab)}
			>
				<SendouTabList sticky>
					{LOBBY_INDEX_TABS.map((tab) => (
						<SendouTab
							id={tab}
							icon={TAB_ICONS[tab]()}
							number={lobbiesOf(tab).length}
							data-testid={`lobbies-${tab}-tab`}
						>
							{t(`lobbies:index.${tab}`)}
						</SendouTab>
					))}
				</SendouTabList>
				{LOBBY_INDEX_TABS.map((tab) => (
					<SendouTabPanel id={tab}>
						{lobbiesOf(tab).length > 0 ? (
							<div class={styles.cards}>
								<For each={lobbiesOf(tab)} keyed={(lobby) => lobby.id}>
									{(lobby) => <LobbyCard lobby={lobby()} />}
								</For>
							</div>
						) : (
							<EmptyState navItem="lobbies">{emptyText(tab)}</EmptyState>
						)}
					</SendouTabPanel>
				))}
			</SendouTabs>
		</Main>
	);
}

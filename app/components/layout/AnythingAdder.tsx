import clsx from "clsx";
import { For, Show } from "solid-js";
import { Plus } from "~/components/icons/lucide";
import { newArtPage } from "~/features/art/art-urls";
import type { LoggedInUser } from "~/features/auth/core/user";
import { useUser } from "~/features/auth/core/user";
import { useGlobalStatus } from "~/features/global-status/GlobalStatusProvider";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import { lfgNewPostPage } from "~/features/lfg/lfg-urls";
import { plusSuggestionsNewPage } from "~/features/plus-suggestions/plus-suggestions-urls";
import { userNewBuildPage } from "~/features/user-page/user-page-urls";
import { newVodPage } from "~/features/vods/vods-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	CALENDAR_NEW_PAGE,
	NEW_TEAM_PAGE,
	NEW_TROPHY_PAGE,
	navIconUrl,
	newAssociationsPage,
	newLobbyPage,
	newScrimPostPage,
	ORGANIZATION_NEW_PAGE,
	TOURNAMENT_NEW_PAGE,
} from "~/utils/urls";
import { SendouButton } from "../elements/Button";
import {
	SendouMenu,
	SendouMenuItem,
	type SendouMenuItemProps,
} from "../elements/Menu";
import styles from "./AnythingAdder.module.css";

export function AnythingAdder() {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const globalStatus = useGlobalStatus();

	const items = (loggedInUser: LoggedInUser): Array<SendouMenuItemProps> => [
		{
			id: "tournament",
			children: t("header.adder.tournament"),
			imagePath: navIconUrl("medal"),
			href: TOURNAMENT_NEW_PAGE,
		},
		{
			id: "organization",
			children: t("header.adder.organization"),
			imagePath: navIconUrl("medal"),
			href: ORGANIZATION_NEW_PAGE,
		},
		{
			id: "calendarEvent",
			children: t("header.adder.calendarEvent"),
			imagePath: navIconUrl("calendar"),
			href: CALENDAR_NEW_PAGE,
		},
		{
			id: "builds",
			children: t("header.adder.build"),
			imagePath: navIconUrl("builds"),
			href: userNewBuildPage(loggedInUser),
		},
		{
			id: "team",
			children: t("header.adder.team"),
			imagePath: navIconUrl("t"),
			href: NEW_TEAM_PAGE,
		},
		{
			id: "scrimPost",
			children: t("header.adder.scrimPost"),
			imagePath: navIconUrl("scrims"),
			href: newScrimPostPage(),
		},
		{
			id: "lobby",
			children: t("header.adder.lobby"),
			imagePath: navIconUrl("lobbies"),
			href: newLobbyPage(),
		},
		{
			id: "association",
			children: t("header.adder.association"),
			imagePath: navIconUrl("associations"),
			href: newAssociationsPage(),
		},
		{
			id: "lfgPost",
			children: t("header.adder.lfgPost"),
			imagePath: navIconUrl("lfg"),
			href: lfgNewPostPage(),
		},
		{
			id: "art",
			children: t("header.adder.art"),
			imagePath: navIconUrl("art"),
			href: newArtPage(),
		},
		{
			id: "vods",
			children: t("header.adder.vod"),
			imagePath: navIconUrl("vods"),
			href: newVodPage(),
		},
		{
			id: "plus",
			children: t("header.adder.plusSuggestion"),
			imagePath: navIconUrl("plus"),
			href: plusSuggestionsNewPage(),
		},
		{
			id: "trophy",
			children: t("header.adder.trophy"),
			imagePath: navIconUrl("trophies"),
			href: NEW_TROPHY_PAGE,
		},
		{
			id: "helpdesk",
			children: t("header.adder.helpdeskRequest"),
			imagePath: navIconUrl("u"),
			href: helpdeskNewPage(),
		},
	];

	return (
		<Show when={user()}>
			{(loggedInUser) => (
				<SendouMenu
					placement="bottom right"
					trigger={
						<SendouButton
							size="small"
							icon={<Plus />}
							class={clsx(
								styles.button,
								globalStatus.status() ? styles.withStatus : null,
							)}
							aria-label={t("common:actions.addNew")}
							data-testid="anything-adder-menu-button"
						>
							<span class={styles.label}>{t("common:actions.addNew")}</span>
						</SendouButton>
					}
				>
					<For each={items(loggedInUser())} keyed={(item) => item.id}>
						{(item) => (
							<SendouMenuItem
								data-testid={`menu-item-${item().id}`}
								{...item()}
							/>
						)}
					</For>
				</SendouMenu>
			)}
		</Show>
	);
}

import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { createMemo, For } from "solid-js";
import { BackLink } from "~/components/BackLink";
import {
	SendouTab,
	SendouTabHeading,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { LogOutButton } from "~/features/auth/components/LogOutButton";
import { useUser } from "~/features/auth/core/user";
import * as userCardEditQueries from "~/features/user-card/api/user-card-edit-queries";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { ogPageImage } from "~/utils/meta-tags";
import { navIconUrl, SETTINGS_PAGE } from "~/utils/urls";
import * as queries from "../api/settings-queries";
import { ChatTab } from "../components/ChatTab";
import { LocaleTab } from "../components/LocaleTab";
import { MatchProfileTab } from "../components/MatchProfileTab";
import { PreferencesTab } from "../components/PreferencesTab";
import { ProfileTab } from "../components/ProfileTab";
import { SettingsMenu } from "../components/SettingsMenu";
import { SoundsTab } from "../components/SoundsTab";
import { ThemeTab } from "../components/ThemeTab";
import { UserCardTab } from "../components/UserCardTab";
import { WidgetsTab } from "../components/WidgetsTab";
import type { SettingsTabSlug } from "../settings-constants";
import { settingsSearchParams } from "../settings-search-params";
import {
	resolveActiveTab,
	SETTINGS_TABS,
	settingsTabGroups,
} from "../settings-tabs";
import styles from "./settings.module.css";

const TAB_CONTENTS: Record<SettingsTabSlug, () => JSX.Element> = {
	profile: ProfileTab,
	widgets: WidgetsTab,
	"user-card": UserCardTab,
	"match-profile": MatchProfileTab,
	preferences: PreferencesTab,
	locale: LocaleTab,
	theme: ThemeTab,
	sounds: SoundsTab,
	chat: ChatTab,
};

const TAB_QUERIES = [
	() => userPageQueries.userProfileForm(),
	() => userPageQueries.widgetsForm(),
	() => userCardEditQueries.userCardEditForm(),
	() => queries.matchProfile(),
	() => queries.ownChatImages(),
	() => queries.translationProgress(),
];

export const route = defineFileRoute("/settings", {
	preload: () => {
		for (const query of TAB_QUERIES) {
			void query();
		}
	},
	info: { preloadGameNames: ["game-badges"] },
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("settings"),
	href: SETTINGS_PAGE,
	type: "IMAGE",
});

export default function SettingsPage() {
	const user = useUser();
	const { t } = useTranslation(["common", "settings"]);
	const [tab, setTab] = useSearchParam(settingsSearchParams, "tab");

	useMetaTags(() => ({
		title: "Settings",
		image: ogPageImage("settings"),
	}));

	// the router drops a query nothing reads after 5 seconds, so these keep the closed tabs' ones ready
	for (const query of TAB_QUERIES) {
		createMemo<unknown>(query);
	}

	const isLoggedIn = () => Boolean(user());
	const groups = () => settingsTabGroups(isLoggedIn());
	const activeTab = () => resolveActiveTab(tab(), isLoggedIn());

	return (
		<Main bigger>
			<div
				class={["stack md", tab() === null ? styles.menuOpen : styles.tabOpen]}
			>
				<div class={styles.header}>
					<PageHeader title={t("common:pages.settings")} />
				</div>
				<div class={styles.tabHeader}>
					<PageHeader
						title={t(SETTINGS_TABS[activeTab()].label)}
						back={
							<BackLink to={SETTINGS_PAGE}>
								{t("common:pages.settings")}
							</BackLink>
						}
					/>
				</div>
				<div class={styles.menu}>
					<SettingsMenu groups={groups()} withLogOut={isLoggedIn()} />
				</div>
				<div class={styles.tabs}>
					<SendouTabs
						orientation="vertical"
						selectedKey={activeTab()}
						onSelectionChange={(key) => {
							// opening the open tab again would count as leaving its form
							if (key === activeTab()) return;

							setTab(key as SettingsTabSlug, { preventScrollReset: false });
						}}
					>
						<SendouTabList
							aria-label={t("common:pages.settings")}
							class={styles.tabList}
							footer={
								isLoggedIn() ? (
									<LogOutButton variant="minimal-destructive" />
								) : null
							}
						>
							<For each={groups()}>
								{(group) => (
									<>
										{isLoggedIn() ? (
											<SendouTabHeading>{t(group.label)}</SendouTabHeading>
										) : null}
										<For each={group.tabs}>
											{(slug) => {
												const { icon: Icon, label } = SETTINGS_TABS[slug];

												return (
													<SendouTab id={slug} icon={<Icon />}>
														{t(label)}
													</SendouTab>
												);
											}}
										</For>
									</>
								)}
							</For>
						</SendouTabList>
						<For each={groups().flatMap((group) => group.tabs)}>
							{(slug) => {
								const Content = TAB_CONTENTS[slug];

								return (
									<SendouTabPanel
										id={slug}
										class={slug === "widgets" ? undefined : styles.narrowPanel}
									>
										<Content />
									</SendouTabPanel>
								);
							}}
						</For>
					</SendouTabs>
				</div>
			</div>
		</Main>
	);
}

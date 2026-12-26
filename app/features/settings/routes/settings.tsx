import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import {
	Globe,
	Map as MapIcon,
	MessageSquare,
	Palette,
	RefreshCcw,
	SlidersHorizontal,
	Volume2,
} from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { LogOutButton } from "~/features/auth/components/LogOutButton";
import { useUser } from "~/features/auth/core/user";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { DISCORD_REFRESH_URL, navIconUrl, SETTINGS_PAGE } from "~/utils/urls";
import * as queries from "../api/settings-queries";
import { ChatTab } from "../components/ChatTab";
import { LocaleTab } from "../components/LocaleTab";
import { MatchProfileTab } from "../components/MatchProfileTab";
import { PreferencesTab } from "../components/PreferencesTab";
import { SoundsTab } from "../components/SoundsTab";
import { ThemeTab } from "../components/ThemeTab";
import type { SettingsTabSlug } from "../settings-constants";
import { settingsSearchParams } from "../settings-search-params";
import { defaultTab, resolveActiveTab } from "../settings-utils";

export const route = defineFileRoute("/settings", {
	preload: () => {
		void queries.matchProfile();
		void queries.ownChatImages();
		void queries.translationProgress();
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["settings", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("settings"),
		href: SETTINGS_PAGE,
		type: "IMAGE",
	}),
};

export default function SettingsPage() {
	const user = useUser();
	const { t } = useTranslation(["common", "settings"]);
	const [tab, setTab] = useSearchParam(settingsSearchParams, "tab");

	useMetaTags(() => ({
		title: "Settings",
		image: ogPageImage("settings"),
	}));

	// the router drops a query nothing reads after 5 seconds, so these keep the closed tabs' ones ready
	createMemo(() => queries.matchProfile());
	createMemo(() => queries.ownChatImages());
	createMemo(() => queries.translationProgress());

	const isLoggedIn = () => Boolean(user());
	const activeTab = () => resolveActiveTab(tab(), isLoggedIn());

	const handleSelectionChange = (key: string) => {
		const slug = key as SettingsTabSlug;
		setTab(slug === defaultTab(isLoggedIn()) ? null : slug);
	};

	return (
		<Main>
			<div class="stack md">
				<div class="stack horizontal justify-between items-center">
					<h2 class="text-lg whitespace-nowrap">
						{t("common:pages.settings")}
					</h2>
					{user() ? (
						<div class="stack horizontal sm flex-wrap justify-end">
							<form method="post" action={DISCORD_REFRESH_URL}>
								<SendouButton
									size="small"
									variant="outlined"
									icon={<RefreshCcw />}
									type="submit"
								>
									{t("settings:refreshFromDiscord")}
								</SendouButton>
							</form>
							<LogOutButton />
						</div>
					) : null}
				</div>
				<SendouTabs
					orientation="vertical"
					selectedKey={activeTab()}
					onSelectionChange={handleSelectionChange}
				>
					<SendouTabList aria-label={t("common:pages.settings")}>
						{user() ? (
							<SendouTab id="match-profile" icon={<MapIcon />}>
								{t("settings:tabs.matchProfile")}
							</SendouTab>
						) : null}
						{user() ? (
							<SendouTab id="preferences" icon={<SlidersHorizontal />}>
								{t("settings:tabs.preferences")}
							</SendouTab>
						) : null}
						<SendouTab id="locale" icon={<Globe />}>
							{t("settings:tabs.locale")}
						</SendouTab>
						<SendouTab id="theme" icon={<Palette />}>
							{t("settings:tabs.theme")}
						</SendouTab>
						{user() ? (
							<SendouTab id="sounds" icon={<Volume2 />}>
								{t("settings:tabs.sounds")}
							</SendouTab>
						) : null}
						{user() ? (
							<SendouTab id="chat" icon={<MessageSquare />}>
								{t("settings:tabs.chat")}
							</SendouTab>
						) : null}
					</SendouTabList>
					{user() ? (
						<SendouTabPanel id="preferences">
							<PreferencesTab />
						</SendouTabPanel>
					) : null}
					{user() ? (
						<SendouTabPanel id="match-profile">
							<MatchProfileTab />
						</SendouTabPanel>
					) : null}
					<SendouTabPanel id="locale">
						<LocaleTab />
					</SendouTabPanel>
					<SendouTabPanel id="theme">
						<ThemeTab />
					</SendouTabPanel>
					{user() ? (
						<SendouTabPanel id="sounds">
							<SoundsTab />
						</SendouTabPanel>
					) : null}
					{user() ? (
						<SendouTabPanel id="chat">
							<ChatTab />
						</SendouTabPanel>
					) : null}
				</SendouTabs>
			</div>
		</Main>
	);
}

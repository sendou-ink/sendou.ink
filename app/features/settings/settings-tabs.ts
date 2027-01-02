import type { Component } from "solid-js";
import {
	Globe,
	IdCard,
	Map as MapIcon,
	MessageSquare,
	Palette,
	Puzzle,
	SlidersHorizontal,
	User,
	Volume2,
} from "~/components/icons/lucide";
import type { SettingsTabSlug } from "./settings-constants";

export const SETTINGS_TABS = {
	profile: { icon: User, label: "settings:tabs.profile" },
	widgets: { icon: Puzzle, label: "settings:tabs.widgets" },
	"user-card": { icon: IdCard, label: "settings:tabs.userCard" },
	"match-profile": { icon: MapIcon, label: "settings:tabs.matchProfile" },
	preferences: { icon: SlidersHorizontal, label: "settings:tabs.preferences" },
	locale: { icon: Globe, label: "settings:tabs.locale" },
	theme: { icon: Palette, label: "settings:tabs.theme" },
	sounds: { icon: Volume2, label: "settings:tabs.sounds" },
	chat: { icon: MessageSquare, label: "settings:tabs.chat" },
} as const satisfies Record<
	SettingsTabSlug,
	{ icon: Component<{ class?: string }>; label: `settings:tabs.${string}` }
>;

export interface SettingsTabGroup {
	label: "settings:groups.you" | "settings:groups.site";
	tabs: SettingsTabSlug[];
}

const LOGGED_IN_GROUPS: SettingsTabGroup[] = [
	{
		label: "settings:groups.you",
		tabs: ["profile", "widgets", "user-card", "match-profile"],
	},
	{
		label: "settings:groups.site",
		tabs: ["preferences", "locale", "theme", "sounds", "chat"],
	},
];

const LOGGED_OUT_GROUPS: SettingsTabGroup[] = [
	{ label: "settings:groups.site", tabs: ["theme", "locale"] },
];

export function settingsTabGroups(isLoggedIn: boolean) {
	return isLoggedIn ? LOGGED_IN_GROUPS : LOGGED_OUT_GROUPS;
}

/** The tab to show for the one in the URL, the first one the viewer has when it is none of theirs. */
export function resolveActiveTab(
	tab: SettingsTabSlug | null,
	isLoggedIn: boolean,
): SettingsTabSlug {
	const slugs = settingsTabGroups(isLoggedIn).flatMap((group) => group.tabs);

	return slugs.find((slug) => slug === tab) ?? slugs[0]!;
}

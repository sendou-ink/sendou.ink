import type { TFunction } from "i18next";
import type { NavIcon } from "~/utils/urls";
import * as Emotes from "./core/Emotes";
import * as Shortcodes from "./core/Shortcodes";

type SiteEmoteT = TFunction<["common", "weapons", "game-misc"]>;

const NAV_ICON_LABEL_KEYS: Partial<Record<NavIcon, string>> = {
	medal: "common:chat.link.tournament",
	t: "common:chat.link.team",
	u: "common:chat.link.user",
	associations: "common:chat.link.associations",
	badges: "common:chat.link.badges",
};

export function siteEmoteName(emote: Emotes.SiteEmote, t: SiteEmoteT) {
	switch (emote.type) {
		case "weapon":
			return t(`weapons:MAIN_${emote.id}`);
		case "sub":
			return t(`weapons:SUB_${emote.id}`);
		case "special":
			return t(`weapons:SPECIAL_${emote.id}`);
		case "ability":
			return t(`game-misc:ABILITY_${emote.id}`);
		case "mode":
			return t(`game-misc:MODE_LONG_${emote.id}`);
		case "nav":
			return t(
				(NAV_ICON_LABEL_KEYS[emote.id] ?? `common:pages.${emote.id}`) as any,
			);
	}
}

export function siteEmoteShortcode(emote: Emotes.SiteEmote, t: SiteEmoteT) {
	return Shortcodes.fromName(siteEmoteName(emote, t));
}

export function siteEmoteEntries(t: SiteEmoteT): Shortcodes.Entry[] {
	return Emotes.SITE_EMOTES.map((emote) => ({
		kind: "emote",
		emote,
		shortcodes: [siteEmoteShortcode(emote, t)],
	}));
}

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

/** A site emote's name in the viewer's language: the weapon's, ability's, mode's or page's. */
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

/** The shortcode a site emote is typed and shown as, from its name in the viewer's language. */
export function siteEmoteShortcode(emote: Emotes.SiteEmote, t: SiteEmoteT) {
	return Shortcodes.fromName(siteEmoteName(emote, t));
}

/** Every site emote as a picker entry. */
export function siteEmoteEntries(t: SiteEmoteT): Shortcodes.Entry[] {
	return Emotes.SITE_EMOTES.map((emote) => ({
		kind: "emote",
		emote,
		shortcodes: [siteEmoteShortcode(emote, t)],
	}));
}

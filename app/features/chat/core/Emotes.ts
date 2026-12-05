/**
 * Site emotes in chat messages: the images of the game's main, sub and special weapons, abilities and modes
 * and of the site's page icons, sent as `<emote-…>` tokens holding the emote's id (`<emote-weapon-40>` is the
 * Splattershot, `<emote-nav-builds>` the builds page icon). The ids are stable, the names the picker finds
 * them by are the translated names of the weapon, ability or page.
 */
import { abilities } from "~/modules/in-game-lists/abilities";
import { modesShort } from "~/modules/in-game-lists/modes";
import type {
	Ability,
	MainWeaponId,
	ModeShort,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	mainWeaponIds,
	specialWeaponIds,
	subWeaponIds,
} from "~/modules/in-game-lists/weapon-ids";
import {
	abilityImageUrl,
	mainWeaponImageUrl,
	modeImageUrl,
	NAV_ICONS,
	type NavIcon,
	navIconUrl,
	specialWeaponImageUrl,
	subWeaponImageUrl,
} from "~/utils/urls";

const EMOTE_TOKEN_REGEX = /<emote-([A-Za-z0-9-]+)>/g;

export type SiteEmote =
	| { type: "weapon"; id: MainWeaponId }
	| { type: "sub"; id: SubWeaponId }
	| { type: "special"; id: SpecialWeaponId }
	| { type: "ability"; id: Ability }
	| { type: "mode"; id: ModeShort }
	| { type: "nav"; id: NavIcon };

/** Every site emote, in the order the picker lists them. */
export const SITE_EMOTES: SiteEmote[] = [
	...mainWeaponIds.map((id) => ({ type: "weapon" as const, id })),
	...subWeaponIds.map((id) => ({ type: "sub" as const, id })),
	...specialWeaponIds.map((id) => ({ type: "special" as const, id })),
	...abilities.map((ability) => ({
		type: "ability" as const,
		id: ability.name,
	})),
	...modesShort.map((id) => ({ type: "mode" as const, id })),
	...NAV_ICONS.map((id) => ({ type: "nav" as const, id })),
];

const SITE_EMOTE_BY_ID = new Map(
	SITE_EMOTES.map((emote) => [emoteId(emote), emote]),
);

type MessagePart =
	| { type: "text"; text: string }
	| { type: "emote"; emote: SiteEmote };

/** The token a site emote is sent as. */
export function token(emote: SiteEmote) {
	return `<emote-${emoteId(emote)}>`;
}

/** A site emote's id, the payload of its token, e.g. `weapon-40`. */
export function emoteId(emote: SiteEmote) {
	return `${emote.type}-${emote.id}`;
}

/** Splits message text into plain text and site emotes, an unknown emote token staying text. */
export function split(contents: string): MessagePart[] {
	const parts: MessagePart[] = [];
	let lastIndex = 0;

	for (const match of contents.matchAll(EMOTE_TOKEN_REGEX)) {
		if (match.index > lastIndex) {
			parts.push({
				type: "text",
				text: contents.slice(lastIndex, match.index),
			});
		}
		const emote = SITE_EMOTE_BY_ID.get(match[1]);
		parts.push(
			emote ? { type: "emote", emote } : { type: "text", text: match[0] },
		);
		lastIndex = match.index + match[0].length;
	}

	if (lastIndex < contents.length) {
		parts.push({ type: "text", text: contents.slice(lastIndex) });
	}

	return parts;
}

/** Replaces each emote token with a single character, so a message's length counts an emote as one character. */
export function collapseTokens(contents: string) {
	return contents.replace(EMOTE_TOKEN_REGEX, "e");
}

/** Whether every emote token of a message is a known site emote. */
export function hasValid(contents: string) {
	return Array.from(contents.matchAll(EMOTE_TOKEN_REGEX)).every((match) =>
		SITE_EMOTE_BY_ID.has(match[1]),
	);
}

/** The URL of a site emote's image. */
export function imageUrl(emote: SiteEmote) {
	switch (emote.type) {
		case "weapon":
			return `${mainWeaponImageUrl(emote.id)}.avif`;
		case "sub":
			return `${subWeaponImageUrl(emote.id)}.avif`;
		case "special":
			return `${specialWeaponImageUrl(emote.id)}.avif`;
		case "ability":
			return `${abilityImageUrl(emote.id)}.avif`;
		case "mode":
			return `${modeImageUrl(emote.id)}.avif`;
		case "nav":
			return `${navIconUrl(emote.id)}.avif`;
	}
}

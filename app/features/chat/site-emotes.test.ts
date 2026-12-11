import { describe, expect, test } from "vitest";
import common from "../../../locales/en/common.json";
import gameMisc from "../../../locales/en/game-misc.json";
import weapons from "../../../locales/en/weapons.json";
import { siteEmoteEntries } from "./site-emotes";

const ENGLISH: Record<string, Record<string, string>> = {
	common,
	"game-misc": gameMisc,
	weapons,
};

const englishT = ((key: string) => {
	const [namespace, name] = key.split(":");
	const translation = ENGLISH[namespace][name];
	if (!translation) throw new Error(`No English translation for ${key}`);

	return translation;
}) as unknown as Parameters<typeof siteEmoteEntries>[0];

describe("siteEmoteEntries", () => {
	test("gives every site emote a translated shortcode of its own", () => {
		const shortcodes = siteEmoteEntries(englishT).flatMap(
			(entry) => entry.shortcodes,
		);

		expect(shortcodes).toContain("splattershot");
		expect(shortcodes).toContain("ink_saver_main");
		expect(shortcodes).toContain("dmg_calc");
		expect(shortcodes).toContain("splat_zones");
		expect(new Set(shortcodes).size).toBe(shortcodes.length);
	});
});

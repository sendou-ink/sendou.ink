import { describe, expect, test } from "vitest";
import * as Shortcodes from "./core/Shortcodes";
import { loadEmojiEntries } from "./emoji-data";

describe("loadEmojiEntries", () => {
	test("maps the dataset's shortcodes to emojis", async () => {
		const entryByShortcode = Shortcodes.index(await loadEmojiEntries());

		expect(entryByShortcode.get("+1")).toMatchObject({ emoji: "👍" });
		expect(entryByShortcode.get("thumbsup")).toMatchObject({ emoji: "👍" });
		expect(entryByShortcode.get("heart")).toMatchObject({ emoji: "❤️" });
	});

	test("names an emoji the shortcodes miss after its label", async () => {
		const entryByShortcode = Shortcodes.index(await loadEmojiEntries());

		expect(entryByShortcode.get("head_shaking_horizontally")).toMatchObject({
			emoji: "🙂‍↔️",
		});
	});

	test("lists emojis in the dataset's order, leaving out skin tones and lone flag letters", async () => {
		const emojis = (await loadEmojiEntries()).map((entry) => entry.emoji);

		expect(emojis[0]).toBe("😀");
		expect(emojis).not.toContain("🏽");
		expect(emojis).not.toContain("🇫");
		expect(emojis).toContain("🇫🇮");
	});
});

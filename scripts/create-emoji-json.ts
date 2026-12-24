// Writes the emojis the chat box suggests (glyph + shortcodes) out of the emojibase-data package

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import emojis from "emojibase-data/en/compact.json";
import githubShortcodes from "emojibase-data/en/shortcodes/github.json";
import * as Shortcodes from "~/features/chat/core/Shortcodes";
import { logger } from "~/utils/logger";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EMOJIS_JSON_PATH = path.join(
	__dirname,
	"..",
	"app",
	"features",
	"chat",
	"data",
	"emojis.json",
);

// skin tones and hair styles, only parts of other emojis; regional indicator letters (pieces of flags) have no group at all
const COMPONENT_GROUP = 2;

const shortcodesByHexcode: Record<string, string | string[]> = githubShortcodes;

const emojisWithShortcodes = emojis
	.filter(
		(emoji) => emoji.group !== undefined && emoji.group !== COMPONENT_GROUP,
	)
	.toSorted((a, b) => (a.order ?? 0) - (b.order ?? 0))
	.map((emoji) => [
		emoji.unicode,
		...[
			shortcodesByHexcode[emoji.hexcode] ?? Shortcodes.fromName(emoji.label),
		].flat(),
	]);

fs.writeFileSync(
	EMOJIS_JSON_PATH,
	`${JSON.stringify(emojisWithShortcodes, null, "\t")}\n`,
);

logger.info(`Wrote ${emojisWithShortcodes.length} emojis`);

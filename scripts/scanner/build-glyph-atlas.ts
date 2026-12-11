/** biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Builds glyph atlases by rendering the Splatoon fonts at the exact scoreboard
 * render sizes, calibrated against the reference fixture:
 *
 *   paint digits  BlitzMain 34px  (tight '0' height ~29px at 1080p)
 *   stat digits   BlitzMain 20px  (~17px)
 *   team digits   BlitzBold 36px  (~28px — bold face, so paint glyphs can't be reused)
 *   names         BlitzMain 20px  (cap height ~17px), ASCII + Latin-1 + kana + symbols
 *
 * Every glyph is written with the row its line's baseline crosses its box at
 * (AtlasMeta's `baseline`): a rendered glyph from the font, a fixture crop from
 * the line it was cut from (see placeFixtureBaselines).
 *
 * The fonts ship with the game and are not committed — drop them into
 * assets/fonts/ (see README). There is no atlas without them: the crops
 * bootstrap-atlas-from-fixture.ts harvests get their baselines here.
 *
 * Usage: pnpm scanner:build-glyph-atlas
 * Writes GLYPH_ATLAS_DIR/*.{png,json}
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import * as R from "remeda";
import {
	DEATH_MESSAGE_TEMPLATES,
	LOCALIZED_WEAPON_NAMES,
} from "../../app/features/scanner/core/detectors/death/localized-messages";
import { ALL_WEAPON_ENTRIES } from "../../app/features/scanner/core/detectors/death/weapon-names";
import { KILL_MESSAGE_TEMPLATES } from "../../app/features/scanner/core/detectors/kill/localized-messages";
import { KILL_TEXT_HEIGHT } from "../../app/features/scanner/core/detectors/kill/rois";
import type { AtlasMeta } from "../../app/features/scanner/core/glyphs";
import {
	ALL_LOBBY_ENTRIES,
	ALL_MODE_ENTRIES,
	ALL_MODE_LABELS,
	ALL_STAGE_ENTRIES,
	RESULT_TAG_ENTRIES,
} from "../../app/features/scanner/core/localized";
import { LANGUAGE_ENTRIES } from "../../app/features/scanner/core/localized-entries";
import { GLYPH_ATLAS_DIR } from "../../app/features/scanner/node/assets-dir";
import { readImage, writePng } from "../../app/features/scanner/node/image-io";
import { readFontCoverage } from "./otf-cmap";

/**
 * Atlases are hybrids: fixture-harvested glyphs (bootstrap-atlas-from-fixture.ts,
 * source:"fixture") are exact in-game pixels preserved across rebuilds;
 * font-rendered glyphs fill the rest of the charset and lose ties to them.
 */

const FONTS_DIR = new URL("../../assets/fonts", import.meta.url).pathname;
const OUT_DIR = GLYPH_ATLAS_DIR;

const FONT_FILES = {
	BlitzMain: "BlitzMain.otf",
	BlitzBold: "BlitzBold.otf",
	/** replay-browser code line and VICTORY/DEFEAT panel tags */
	Rowdy: "FOT-RowdyStd-EB.otf",
	/** JA death message (together with Rowdy — see death-weapon-ja) */
	Kurokane: "FOT-KurokaneStd-EB.otf",
} as const;

/**
 * Which codepoints each font maps: canvas silently substitutes a system font
 * for the rest (the Blitz cuts have no kanji/hangul/hanzi), so charsets are
 * filtered through this so no wrong-font glyphs get baked into the atlases.
 */
const fontCoverage: Record<string, (codepoint: number) => boolean> = {};

for (const [family, file] of Object.entries(FONT_FILES)) {
	const path = join(FONTS_DIR, file);
	if (!existsSync(path)) {
		console.error(
			[
				`font not found: ${path}`,
				"",
				"The Splatoon fonts are proprietary and not committed. Get",
				"Decrypted/BlitzMain.otf and Decrypted/BlitzBold.otf (e.g. from the",
				"splatoon3-fonts repo) into assets/fonts/.",
			].join("\n"),
		);
		process.exit(1);
	}
	GlobalFonts.registerFromPath(path, family);
	fontCoverage[family] = readFontCoverage(path);
}

const DIGITS = "0123456789";

function nameCharset(): string[] {
	const chars: string[] = [];
	for (let c = 33; c <= 126; c++) chars.push(String.fromCharCode(c)); // ASCII
	for (let c = 0xa1; c <= 0xff; c++) chars.push(String.fromCharCode(c)); // Latin-1
	for (let c = 0x3041; c <= 0x3096; c++) chars.push(String.fromCharCode(c)); // hiragana
	for (let c = 0x30a1; c <= 0x30fa; c++) chars.push(String.fromCharCode(c)); // katakana
	chars.push("・", "ー", "、", "。", "「", "」");
	chars.push("★", "☆", "●", "♪"); // name decorations
	return [...new Set(chars)];
}

/**
 * Greek letters players stylize names with, added per attested fixture only
 * ("Rιppιηg_H"): most of the block are homoglyphs of latin/kana at capture
 * fidelity (ε~c, ο~o) and displace correct matches on ranking noise. Even a
 * few narrow glyphs shift an atlas's median width enough to change
 * wide-segment splitting, so it stays out of the death-tag charset until attested.
 */
const NAME_GREEK = "ιαβψΞηΛ"; // ι, η: "Rιppιηg_H" (η's leg hangs under the baseline, which an 'n' never does), α: "◇Dαrz™" (special-symbols fixture), β: "エキヒヒリヨβノ、" (quick log manta-maria), Ξ: "BΞ Bagel!" (anarchy-series-tower-control-double-eight), Λ: "☆★」V「ΛGN№★☆" (battle log wahoo-world, cap height where the font's '▲' is smaller)

/**
 * The rest of the in-game name editor's symbol pickers (sendou.ink's
 * IN_GAME_NAME_CHARACTER_CATEGORIES "symbols" + "cjk-symbols"), minus what
 * nameCharset() already carries and chars the Blitz cmap doesn't map
 * (nameExtras() checks at build time). "•" stays out: BlitzMain's
 * bullet is a 4px dot, the on-screen circle comes from "●" via RENDER_ALIASES.
 * Only the fullwidth "～" (U+FF5E), the form fixture labels attest — the wave
 * dash "〜" (U+301C) is a pixel-identical homoglyph that would duel it. Of the
 * other fullwidth symbols only those unlike their ASCII twin. "“" and "▲" are
 * not in the picker but fixture labels attest them.
 * Scoreboard-names only (not death-tag) until attested, like NAME_GREEK.
 */
const NAME_SYMBOLS =
	"′‘’…“”‐―←→↑↓⇒⇔˜€ƒ∞√∀⊂⊃∴∵∂⌒№♭♀♂○◎□■◇◆△▲▽†※™【】々〆〒仝～＋＜＞＾＿";

/**
 * The name editor's accented letters beyond Latin-1, minus those that read as
 * a Latin-1 twin at capture fidelity (ā~ä, ń~ó, ő~ò, œ~æ, Ŕ~Á…): duelling
 * twins flip correct reads on ranking noise, the twin is the better guess.
 */
const NAME_LATIN_EXTENDED =
	"ăćċčďǆǳğġģħĳķļľłņňŕřšśşťțųźżžĊČĞĠĢĦĪĮİĲĶĹĻĽŁŅŒŘŠŚŞŤȚŲŸŹŻŽ";

/**
 * Render the key char but emit it as the value: in-game names show "•" as a
 * full-size filled circle (BlitzMain's own "•" is a 4px dot never seen on
 * screen) and fixture labels write it as "•".
 */
const RENDER_ALIASES: Record<string, string> = { "●": "•" };

interface GlyphBitmap {
	char: string;
	w: number;
	h: number;
	/** grayscale, white-on-black (alpha coverage) */
	data: Uint8Array;
	source: "fixture" | "font";
	/** rows from the bitmap's top down to its line's baseline (AtlasMeta) */
	baseline?: number;
	/** a fixture crop's text line and top row within it (AtlasMeta) */
	line?: { id: number; top: number };
}

/** Carry fixture-harvested glyphs over from the existing atlas, if any. */
async function readFixtureGlyphs(name: string): Promise<GlyphBitmap[]> {
	const pngPath = join(OUT_DIR, `${name}.png`);
	const jsonPath = join(OUT_DIR, `${name}.json`);
	if (!existsSync(pngPath) || !existsSync(jsonPath)) return [];
	const meta = JSON.parse(readFileSync(jsonPath, "utf8")) as AtlasMeta;
	const png = await readImage(pngPath);
	return meta.glyphs
		.filter((g) => g.source === "fixture")
		.map((g) => {
			const data = new Uint8Array(g.w * g.h);
			for (let y = 0; y < g.h; y++) {
				for (let x = 0; x < g.w; x++) {
					data[y * g.w + x] =
						png.data[((g.y + y) * png.width + (g.x + x)) * 4]!;
				}
			}
			return {
				char: g.char,
				w: g.w,
				h: g.h,
				data,
				source: "fixture" as const,
				baseline: g.baseline,
				line: g.line,
			};
		});
}

/**
 * Renders one glyph and tight-crops it via the alpha channel, keeping where
 * the font's baseline runs through the crop. xScale < 1 condenses
 * horizontally (the JA death message renders squeezed to ~3/4 width).
 */
function renderGlyph(
	family: string,
	px: number,
	char: string,
	xScale = 1,
): GlyphBitmap | null {
	const size = px * 4;
	const canvas = createCanvas(size, size);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "white";
	ctx.font = `${px}px ${family}`;
	ctx.textBaseline = "middle";
	ctx.scale(xScale, 1);
	ctx.fillText(char, px / xScale, size / 2);
	const baselineY = size / 2 - ctx.measureText(char).alphabeticBaseline;
	const img = ctx.getImageData(0, 0, size, size);
	let x0 = size;
	let x1 = -1;
	let y0 = size;
	let y1 = -1;
	let ink = 0;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			if (img.data[(y * size + x) * 4 + 3]! > 128) {
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
				ink++;
			}
		}
	}
	if (x1 < 0 || ink < 4) return null;
	const pad = 1;
	const w = x1 - x0 + 1 + 2 * pad;
	const h = y1 - y0 + 1 + 2 * pad;
	const data = new Uint8Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const sx = x0 - pad + x;
			const sy = y0 - pad + y;
			if (sx < 0 || sy < 0 || sx >= size || sy >= size) continue;
			data[y * w + x] = img.data[(sy * size + sx) * 4 + 3]!;
		}
	}
	return {
		char,
		w,
		h,
		data,
		source: "font",
		baseline: round2(baselineY - (y0 - pad)),
	};
}

function round2(value: number): number {
	return Math.round(value * 100) / 100;
}

/** Rows from the bitmap's top to the end of its ink, as the recognizer crops it. */
function inkBottom(glyph: GlyphBitmap): number {
	for (let y = glyph.h - 1; y >= 0; y--) {
		for (let x = 0; x < glyph.w; x++) {
			if (glyph.data[y * glyph.w + x]! > 128) return y + 1;
		}
	}
	return glyph.h;
}

/**
 * Places the baseline of every fixture crop that knows its text line. The
 * crops of a line keep their rows within it, and the font says how far under
 * (or over) the baseline each of its characters ends, so every crop implies a
 * baseline for the line and the median is taken: a line of kana has no flat
 * capital to read it off, and a mislabeled or noisy crop is outvoted.
 */
function placeFixtureBaselines(name: string, glyphs: GlyphBitmap[]): void {
	const descents = new Map<string, number[]>();
	for (const glyph of glyphs) {
		if (glyph.source !== "font" || glyph.baseline === undefined) continue;
		const known = descents.get(glyph.char) ?? [];
		known.push(inkBottom(glyph) - glyph.baseline);
		descents.set(glyph.char, known);
	}
	const lines = new Map<number, GlyphBitmap[]>();
	for (const glyph of glyphs) {
		if (glyph.source !== "fixture" || !glyph.line) continue;
		lines.set(glyph.line.id, [...(lines.get(glyph.line.id) ?? []), glyph]);
	}
	let unplaced = 0;
	for (const crops of lines.values()) {
		const implied = crops.flatMap((crop) => {
			const descent = descents.get(crop.char);
			return descent
				? [crop.line!.top + inkBottom(crop) - (R.median(descent) ?? 0)]
				: [];
		});
		const impliedBaseline = R.median(implied);
		for (const crop of crops) {
			crop.baseline =
				impliedBaseline !== undefined
					? round2(impliedBaseline - crop.line!.top)
					: undefined;
		}
		if (implied.length === 0) unplaced += crops.length;
	}
	const lineless = glyphs.filter(
		(g) => g.source === "fixture" && !g.line && g.baseline === undefined,
	).length;
	if (unplaced + lineless > 0) {
		console.info(
			`${name}: ${unplaced + lineless} fixture glyphs without a baseline (rerun scanner:bootstrap-atlas)`,
		);
	}
}

/** Pack glyphs into rows (wrapping at maxWidth) and write PNG + JSON. */
function writeAtlas(name: string, height: number, glyphs: GlyphBitmap[]): void {
	const spacing = 2;
	const maxWidth = 1600;
	const meta: AtlasMeta = { height, glyphs: [] };
	let x = spacing;
	let y = spacing;
	let rowH = 0;
	let atlasW = 0;
	for (const g of glyphs) {
		if (x + g.w + spacing > maxWidth) {
			x = spacing;
			y += rowH + spacing;
			rowH = 0;
		}
		meta.glyphs.push({
			char: g.char,
			x,
			y,
			w: g.w,
			h: g.h,
			source: g.source,
			baseline: g.baseline,
			line: g.line,
		});
		x += g.w + spacing;
		rowH = Math.max(rowH, g.h);
		atlasW = Math.max(atlasW, x);
	}
	const atlasH = y + rowH + spacing;

	const pixels = new Uint8ClampedArray(atlasW * atlasH * 4);
	for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
	meta.glyphs.forEach((m, i) => {
		const g = glyphs[i]!;
		for (let gy = 0; gy < g.h; gy++) {
			for (let gx = 0; gx < g.w; gx++) {
				const v = g.data[gy * g.w + gx]!;
				const o = ((m.y + gy) * atlasW + (m.x + gx)) * 4;
				pixels[o] = v;
				pixels[o + 1] = v;
				pixels[o + 2] = v;
			}
		}
	});
	writePng(join(OUT_DIR, `${name}.png`), {
		width: atlasW,
		height: atlasH,
		data: pixels,
	});
	writeFileSync(join(OUT_DIR, `${name}.json`), JSON.stringify(meta, null, 2));
	console.info(
		`${name}: ${glyphs.length} glyphs (${atlasW}x${atlasH}) -> ${name}.{png,json}`,
	);
}

interface AtlasPart {
	family: string;
	/** in-game render size varies by ±1px; multiple template sizes per char */
	pxs: number[];
	chars: string[];
	/** horizontal condensation applied in-game (default 1 = none) */
	xScale?: number;
}

async function build(
	name: string,
	height: number,
	parts: AtlasPart[],
): Promise<void> {
	const glyphs: GlyphBitmap[] = await readFixtureGlyphs(name);
	const fixtureCount = glyphs.length;
	const missing: string[] = [];
	for (const { family, pxs, chars, xScale } of parts) {
		for (const ch of chars) {
			let found = false;
			for (const px of pxs) {
				const g = renderGlyph(family, px, ch, xScale ?? 1);
				if (g) {
					glyphs.push({ ...g, char: RENDER_ALIASES[ch] ?? ch });
					found = true;
				}
			}
			if (!found) missing.push(ch);
		}
	}
	if (missing.length > 0) {
		console.info(
			`${name}: ${missing.length} chars not renderable, skipped: ${missing.join("")}`,
		);
	}
	console.info(
		`${name}: carrying over ${fixtureCount} fixture-harvested glyphs`,
	);
	placeFixtureBaselines(name, glyphs);
	writeAtlas(name, height, glyphs);
}

/** NAME_SYMBOLS and NAME_LATIN_EXTENDED chars the font actually maps. */
function nameExtras(family: string): string[] {
	const covers = fontCoverage[family]!;
	return [...NAME_SYMBOLS, ...NAME_LATIN_EXTENDED].filter((ch) =>
		covers(ch.codePointAt(0)!),
	);
}

/** Unique non-space characters across a set of known strings. */
function charsOf(entries: readonly string[]): string[] {
	return [...new Set(entries.flatMap((e) => [...e.replace(/ /g, "")]))];
}

mkdirSync(OUT_DIR, { recursive: true });
await build("scoreboard-paint-digits", 29, [
	{ family: "BlitzMain", pxs: [34], chars: [...DIGITS] },
]);
await build("scoreboard-stat-digits", 17, [
	{ family: "BlitzMain", pxs: [20], chars: [...DIGITS] },
]);
await build("scoreboard-team-digits", 28, [
	{ family: "BlitzBold", pxs: [36], chars: [...DIGITS] },
]);
await build("scoreboard-names", 17, [
	{
		family: "BlitzMain",
		pxs: [19, 20],
		chars: [...nameCharset(), ...NAME_GREEK, ...nameExtras("BlitzMain")],
	},
]);
/**
 * Localized closed-set charsets (all 14 game languages), restricted to the
 * Latin scripts (< U+0250) the fixtures attest: wholesale Cyrillic/kana/
 * ideograph glyphs displace Latin matches on ranking noise (adding them
 * regressed the English fixtures), so non-Latin entries stay in the closed
 * sets but their glyphs wait for fixtures. Chars the font doesn't map are
 * dropped too (canvas would render a system-font substitute).
 */
function localizedChars(texts: readonly string[], family: string): string[] {
	const covers = fontCoverage[family]!;
	return charsOf(texts).filter((ch) => {
		const cp = ch.codePointAt(0)!;
		return cp < 0x250 && covers(cp);
	});
}

const lobbyTexts = ALL_LOBBY_ENTRIES.map((e) => e.text);
const modeTexts = ALL_MODE_ENTRIES.map((e) => e.text);
const stageTexts = ALL_STAGE_ENTRIES.map((e) => e.text);
const resultTexts = RESULT_TAG_ENTRIES.map((e) => e.text);

// header: lobby tag is BlitzMain ~24px; the mode/stage line mixes bold mode
// text with regular stage text, so its atlas carries both faces
await build("scoreboard-header-lobby", 19, [
	{
		family: "BlitzMain",
		pxs: [23, 24],
		chars: localizedChars(lobbyTexts, "BlitzMain"),
	},
]);
await build("scoreboard-header-line", 24, [
	{
		family: "BlitzBold",
		pxs: [34, 35],
		chars: localizedChars(modeTexts, "BlitzBold"),
	},
	{
		family: "BlitzMain",
		pxs: [22, 23],
		chars: localizedChars(stageTexts, "BlitzMain"),
	},
]);
// JA header: the same Blitz faces, whose kana the Latin atlases leave out
// (see localizedChars). A separate pair the header falls back to when the
// Latin read doesn't snap, like death-weapon-ja. The Blitz cuts have no kanji
// (stage names like ヤガラ市場 still snap on their kana). The bold mode kana
// render smaller than the Latin mode text: 30-31px peaked in a sweep against
// the -I23PqqYtHQ VoD (ガ's dakuten still splits off, the rest of the
// mode reads exact and snaps).
const jaEntries = LANGUAGE_ENTRIES.find((l) => l.lang === "JPja")!;
await build("scoreboard-header-lobby-ja", 19, [
	{
		family: "BlitzMain",
		pxs: [23, 24],
		chars: coveredChars(
			jaEntries.lobbies.map((e) => e.text),
			"BlitzMain",
		),
	},
]);
await build("scoreboard-header-line-ja", 24, [
	{
		family: "BlitzBold",
		pxs: [30, 31],
		chars: coveredChars(
			jaEntries.modes.map((e) => e.text),
			"BlitzBold",
		),
	},
	{
		family: "BlitzMain",
		pxs: [22, 23],
		chars: coveredChars(
			jaEntries.stages.map((e) => e.text),
			"BlitzMain",
		),
	},
]);
// JA header stage: re-read on a line whose mode and stage don't snap as a pair,
// as the pair atlas has no kanji (ナメロウ金属). Kana in BlitzMain, kanji in
// Kurokane, both ~22px tight (24-25px renders).
await build("scoreboard-header-stage-ja", 24, [
	{
		family: "BlitzMain",
		pxs: [24, 25],
		chars: coveredChars(
			jaEntries.stages.map((e) => e.text),
			"BlitzMain",
		),
	},
	{
		family: "Kurokane",
		pxs: [23, 24, 25],
		chars: coveredChars(
			jaEntries.stages.map((e) => e.text),
			"Kurokane",
		).filter(isKanji),
	},
]);
// replay browser: the code line and the VICTORY/DEFEAT panel tags render in
// FOT-RowdyStd-EB (tight height 25px at ~32px, 30px at ~38px)
await build("scoreboard-replay-code", 25, [
	{
		family: "Rowdy",
		pxs: [31, 32, 33],
		chars: [...DIGITS, ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "-"],
	},
]);
await build("scoreboard-replay-result", 30, [
	{
		family: "Rowdy",
		pxs: [37, 38],
		chars: localizedChars(resultTexts, "Rowdy"),
	},
]);
// map-start intro splash: the mode title on the center splat is BlitzBold
// (~76px tight caps at 1080p; a px sweep reads best at 99-101), the stage name
// bottom-right is BlitzMain (~40px tight; 46-48px render). The constant "MODE"
// label is BlitzMain too, read with the stage atlas rescaled to ~48px.
await build("map-start-mode", 76, [
	{
		family: "BlitzBold",
		pxs: [99, 100, 101],
		chars: localizedChars(modeTexts, "BlitzBold"),
	},
]);
await build("map-start-stage", 40, [
	{
		family: "BlitzMain",
		pxs: [46, 47, 48],
		chars: localizedChars([...stageTexts, ...ALL_MODE_LABELS], "BlitzMain"),
	},
]);
// JA intro splash, a separate pair the detector reads with only when the Latin
// "MODE" label doesn't read (kana would displace Latin matches, see
// localizedChars). The title kana render at the Latin title's size, the label
// and stage kana in BlitzMain a little over the Latin stage's, and the stage
// names' kanji (ナメロウ金属) in Kurokane, which the Blitz cuts have none of.
await build("map-start-mode-ja", 76, [
	{
		family: "BlitzBold",
		pxs: [99, 100, 101],
		chars: coveredChars(
			jaEntries.modes.map((e) => e.text),
			"BlitzBold",
		),
	},
]);
const jaStageTexts = [
	...jaEntries.stages.map((e) => e.text),
	jaEntries.modeLabel,
];
await build("map-start-stage-ja", 40, [
	{
		family: "BlitzMain",
		pxs: [47, 48, 49],
		chars: coveredChars(jaStageTexts, "BlitzMain"),
	},
	{
		family: "Kurokane",
		pxs: [46, 47, 48],
		chars: coveredChars(jaStageTexts, "Kurokane").filter(isKanji),
	},
]);
// death screen: the localized "Splatted by <weapon>!" burst (tight caps ~28px;
// the face reads between the two Blitz cuts at capture fidelity, so carry both)
// and the splash-tag name: BlitzBold for latin, the angular Rowdy face for kana
const deathWeaponTexts = [
	...ALL_WEAPON_ENTRIES.map((e) => e.name),
	...Object.values(LOCALIZED_WEAPON_NAMES).flatMap((names) =>
		names.map((n) => n.text),
	),
	...DEATH_MESSAGE_TEMPLATES.flatMap((t) => [
		t.constText,
		t.weaponPre,
		t.weaponPost,
	]),
];
await build("death-weapon", 34, [
	{
		family: "BlitzMain",
		pxs: [40, 41],
		chars: localizedChars(deathWeaponTexts, "BlitzMain"),
	},
	{
		family: "BlitzBold",
		pxs: [43, 44],
		chars: localizedChars(deathWeaponTexts, "BlitzBold"),
	},
]);
// JA death message, a separate atlas read only by the JA line ROIs: mixing kana
// into the Latin set would shift its median width (breaking wide-segment
// splitting) and displace Latin matches. The in-game JP face renders condensed
// and sits between the two FOT cuts (ス/ク read as Kurokane, で as Rowdy), so
// carry both at the (px, xScale) pairs that peaked in an NCC sweep against the
// classic-squiffer-jp fixture. KO/ZH names stay in the closed sets without an atlas.
const deathJaTexts = [
	...(LOCALIZED_WEAPON_NAMES.JPja ?? []).map((n) => n.text),
	...DEATH_MESSAGE_TEMPLATES.filter((t) =>
		t.langs.some((l) => l.endsWith("ja")),
	).flatMap((t) => [t.constText, t.weaponPre, t.weaponPost]),
];
function coveredChars(texts: readonly string[], family: string): string[] {
	const covers = fontCoverage[family]!;
	return charsOf(texts).filter((ch) => covers(ch.codePointAt(0)!));
}
function isKanji(ch: string): boolean {
	const cp = ch.codePointAt(0)!;
	return cp >= 0x4e00 && cp <= 0x9fff;
}
await build("death-weapon-ja", 40, [
	{
		family: "Kurokane",
		pxs: [44, 46],
		xScale: 0.75,
		chars: coveredChars(deathJaTexts, "Kurokane"),
	},
	{
		family: "Rowdy",
		pxs: [38, 40],
		xScale: 0.8,
		chars: coveredChars(deathJaTexts, "Rowdy"),
	},
]);
// nominal 42 with the detector scaling to 46 reads strictly better than a
// native-46 render (the cubic upscale slightly fattens strokes the way the
// in-game compositing does; a native render splits か into two segments)
await build("death-tag-name", 42, [
	{ family: "BlitzBold", pxs: [53, 54], chars: nameCharset() },
	{ family: "Rowdy", pxs: [52, 54], chars: nameCharset() },
]);
// kill feed: the "Splatted <name>!" rows bottom-center, BlitzMain with ~24px
// caps (kill/rois.ts) — the scoreboard-names charset plus every language's row text
const killFeedTexts = KILL_MESSAGE_TEMPLATES.flatMap((t) => [t.pre, t.post]);
await build("kill-feed", KILL_TEXT_HEIGHT, [
	{
		family: "BlitzMain",
		pxs: [28, 29],
		chars: [
			...nameCharset(),
			...NAME_GREEK,
			...nameExtras("BlitzMain"),
			...localizedChars(killFeedTexts, "BlitzMain"),
		],
	},
]);

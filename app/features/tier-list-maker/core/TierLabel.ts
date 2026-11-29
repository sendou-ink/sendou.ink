/**
 * How a tier's label is drawn: its name shrinking to fit the fixed-width label and its text
 * staying readable on whatever color the user picked. Shared by the editor and the exported image.
 */

const FONT_SIZES = [
	{ maxLength: 3, rem: 1.5, fontSize: "var(--font-xl)" },
	{ maxLength: 8, rem: 1.2, fontSize: "var(--font-lg)" },
	{ maxLength: 15, rem: 1, fontSize: "var(--font-md)" },
	{ maxLength: 25, rem: 0.9, fontSize: "var(--font-sm)" },
	{ maxLength: 35, rem: 0.8, fontSize: "var(--font-xs)" },
	{
		maxLength: Number.POSITIVE_INFINITY,
		rem: 0.7,
		fontSize: "var(--font-2xs)",
	},
] as const;

/** Room a line of the name has, the `max-width` of `.tierName` in `TierRow.module.css`. */
const LINE_WIDTH_REM = 5.625;

/** A run of characters the browser keeps on one line: a word, where Chinese, Japanese and Korean text wraps anywhere. */
const UNBREAKABLE_RUN =
	/[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu;

const LIGHT_COLOR_LUMINANCE_THRESHOLD = 0.5;

/**
 * Font size (a CSS variable) of the tier's name: smaller the longer the name is, and small enough
 * for its widest word to fit on a line, so a word is not cut in two ("Counterpic" / "k").
 */
export function fontSize(name: string) {
	const widestWordEm = Math.max(
		0,
		...(name.match(UNBREAKABLE_RUN) ?? []).map(estimatedWidthEm),
	);

	const fitting = FONT_SIZES.find(
		(size) =>
			name.length <= size.maxLength &&
			widestWordEm * size.rem <= LINE_WIDTH_REM,
	);

	return (fitting ?? FONT_SIZES[FONT_SIZES.length - 1]).fontSize;
}

/** Whether dark text and icons read better on the given `#rgb` or `#rrggbb` color than light ones. */
export function isLightColor(hex: string) {
	const channels = hexChannels(hex);
	if (!channels) return false;

	const [r, g, b] = channels;
	const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

	return luminance > LIGHT_COLOR_LUMINANCE_THRESHOLD;
}

/** Text color (a CSS variable) that stays readable on a tier's `#rgb` or `#rrggbb` background color. */
export function textColor(hex: string) {
	return isLightColor(hex)
		? "var(--color-text-on-light)"
		: "var(--color-text-on-dark)";
}

function hexChannels(hex: string) {
	const digits = hex.replace("#", "");
	const channels =
		digits.length === 3
			? digits.split("").map((digit) => `${digit}${digit}`)
			: digits.match(/.{2}/g);

	if (!channels || channels.length < 3) return null;

	const parsed = channels
		.slice(0, 3)
		.map((channel) => Number.parseInt(channel, 16));

	return parsed.some(Number.isNaN) ? null : parsed;
}

function estimatedWidthEm(word: string) {
	let width = 0;
	for (const char of word) {
		width += charWidthEm(char);
	}

	return width;
}

/** The widest a character of its kind is in the label's font (Lexend semibold), so the estimate never comes out short. */
function charWidthEm(char: string) {
	if ("ijl.,'!:|".includes(char)) return 0.31;
	if ("ftr()-".includes(char)) return 0.44;
	if ("mw".includes(char)) return 0.95;
	if ("MW".includes(char)) return 0.99;
	if (char !== char.toLowerCase()) return 0.8;

	return 0.66;
}

/** The two inks of the wave logo: A colours the top lines, B the bottom ones. */
type WaveLogoInk = "a" | "b";

interface WaveLogoLine {
	/** 0 = top. */
	row: number;
	/** The y the row's wave swings around. */
	y: number;
	/** The ink of the row's half of the tile, which the whole row has unless it is split. */
	ink: WaveLogoInk;
	/** Where the row can switch ink unseen under the S, null when the S covers no stretch of it wide enough (or without a hit test). */
	switchX: number | null;
	isSplit: boolean;
}

interface WaveLogoSegment {
	key: string;
	/** The line's row, or for an edge row its place in the same count: -1 is the first one above the square. */
	row: number;
	ink: WaveLogoInk;
	/** Runs in the direction ink A sweeps over it: outward from the switch point, or alternating per row. */
	d: string;
	/** This segment's turn when ink A takes over, 0 = first. Null for ink A's own. */
	takeoverStep: number | null;
	/** The lines' stroke width, or wider where an ink's rows close up into one solid shape. */
	strokeWidth: number;
}

/** How fast ink A takes the mark over: a step lasts `duration` ms after a pause of `stagger` ms. */
interface WaveLogoTakeoverTiming {
	duration: number;
	stagger: number;
	easing: string;
}

/**
 * Everything an SVG of the wave logo is drawn from, at one size. Coordinates are in glyph units (the S is 130 tall)
 * around the origin. Built by the logo generator, a script outside this repo that has a copy of these types, and
 * drawn by `WaveLogo`.
 */
export interface WaveLogoGeometry {
	/** Square and centred on the origin: `min min side side`. */
	viewBox: { min: number; side: number };
	/** Whether this is the mark of small sizes: fewer and thicker lines, the text bigger. */
	isSmall: boolean;
	/** The rows of the square. */
	lines: WaveLogoLine[];
	/** The paths to stroke in row order: one per line that shows, two for a split one, and one per edge row. */
	segments: WaveLogoSegment[];
	/** Of the lines that are not widened into a solid shape. */
	strokeWidth: number;
	/** SVG's `stroke-miterlimit` of the lines. */
	miterLimit: number;
	inks: Record<WaveLogoInk, string>;
	/** The inks where the mark is on a light page without its tile: darker ones where the usual are too pale there. */
	inksOnLight: Record<WaveLogoInk, string>;
	/** The S outline with the translation and scale that put it in place. */
	glyph: { d: string; x: number; y: number; scale: number };
	/** The outline of the word "ink" below the S with its translation and scale, null without the word. */
	inkText: { d: string; x: number; y: number; scale: number } | null;
	/** Stroke width that leaves `gap` of background showing around the S. */
	gapStrokeWidth: number;
	background: string;
	/** Fill of the S and the word, not used when the lines fill them. */
	sColor: string;
	/** Whether the lines are drawn inside the text only, in place of its fill and gap: the S and the word, or the S alone when the word is solid. */
	isWavesInText: boolean;
	/**
	 * Set when the word "ink" is one solid shape in ink B and not filled with the lines: a straight line across the
	 * word and as thick as it, which ink A's takeover shows over the whole word at once, a short pause after ink B's
	 * lines in the S are swept.
	 */
	inkTextCover: { d: string; strokeWidth: number; takeoverStep: number } | null;
	/** Percent of the tile's side. */
	tileRadius: number;
	/**
	 * What to crop to when the mark is shown without its tile: the box of the S and the word. Null when the lines
	 * are drawn outside the text too, as they are what the tile is made of.
	 */
	markBox: { x: number; y: number; width: number; height: number } | null;
	takeover: WaveLogoTakeoverTiming;
}

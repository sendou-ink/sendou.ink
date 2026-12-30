/**
 * How the wave logo moves when it sinks on hover: its lines go up until the bottom ink has passed the top, and to
 * the right the whole time so that the waves run one way. The lines of a geometry are only a little longer than
 * the logo is wide, so they are repeated to the left, a wavelength apart, for as far as they travel.
 */

import type { WaveLogoGeometry } from "./wave-logo-types";

const DRIFT_WAVELENGTHS = 2;
const RISE_MARGIN = 1;
// what a repeat shows past its wavelength, so that no seam shows where two meet
const REPEAT_OVERLAP = 12;

const motions = new WeakMap<WaveLogoGeometry, Motion | null>();

/**
 * The distances of the sinking of a geometry, in its own units: `riseBy` up and `driftBy` to the right for the
 * lines, the stretch of the lines to repeat (`repeat.x` to `repeat.x + repeat.width`, drawn again moved by each of
 * `repeat.offsets`) and the line of the bottom ink that follows the lines up (`flood`). Null for a geometry
 * without a line of the bottom ink. Worked out once per geometry, as the logo is on every page.
 */
export function motion(geometry: WaveLogoGeometry): Motion | null {
	let known = motions.get(geometry);
	if (known === undefined) {
		known = calculatedMotion(geometry);
		motions.set(geometry, known);
	}

	return known;
}

type Motion = NonNullable<ReturnType<typeof calculatedMotion>>;

function calculatedMotion(geometry: WaveLogoGeometry) {
	const surfaceSegment = geometry.segments.find(
		(segment) => segment.ink === "b",
	);
	const lastSegment = geometry.segments.findLast(
		(segment) => segment.ink === "b",
	);
	const [firstLine, secondLine] = geometry.lines;
	if (!surfaceSegment || !lastSegment || !firstLine || !secondLine) return null;

	const surface = anchorsOf(surfaceSegment.d);
	if (surface.length === 0) return null;

	const { min, side } = geometry.viewBox;
	const shownTop = geometry.isWavesInText ? geometry.glyph.y : min;
	const shownLeft = geometry.isWavesInText ? geometry.glyph.x : min;
	const lineLeft = Math.min(...surface.map((point) => point.x));
	const surfaceBottom = Math.max(...surface.map((point) => point.y));

	const driftWithoutRepeats = Math.max(0, shownLeft - lineLeft);
	const wavelength = wavelengthOf(surface);
	const driftBy = wavelength
		? wavelength * DRIFT_WAVELENGTHS
		: driftWithoutRepeats;
	const repeatCount = wavelength
		? Math.max(0, Math.ceil((driftBy - driftWithoutRepeats) / wavelength))
		: 0;

	const lastLineY =
		firstLine.y + lastSegment.row * (secondLine.y - firstLine.y);

	return {
		riseBy:
			surfaceBottom - surfaceSegment.strokeWidth / 2 - shownTop + RISE_MARGIN,
		driftBy,
		repeat: {
			x: lineLeft,
			width: (wavelength ?? 0) + REPEAT_OVERLAP,
			offsets: Array.from(
				{ length: repeatCount },
				(_, index) => -(index + 1) * (wavelength ?? 0),
			),
		},
		flood: {
			d: `M${min - side - driftBy} ${lastLineY + side / 2}H${min + 2 * side}`,
			strokeWidth: side,
		},
	};
}

// the points a line goes through: its paths are an "M" followed by cubic curves, all absolute
function anchorsOf(d: string) {
	const numbers = d.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
	const anchors: Array<{ x: number; y: number }> = [];

	for (let index = 0; index + 1 < numbers.length; index += 6) {
		anchors.push({ x: numbers[index], y: numbers[index + 1] });
	}

	return anchors;
}

// from one crest to the next (up is the smaller y), null for a line with fewer than two
function wavelengthOf(anchors: Array<{ x: number; y: number }>) {
	const crests = anchors.filter((anchor, index) => {
		const previous = anchors[index - 1];
		const next = anchors[index + 1];

		return previous && next && anchor.y < previous.y && anchor.y <= next.y;
	});
	if (crests.length < 2) return null;

	return Math.abs(crests[1].x - crests[0].x);
}

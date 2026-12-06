/**
 * A map's Rainmaker counts as its count image holds them. The count is what the game shows for a
 * position: the 100 a team starts with, down to 1 at the pedestal, another before the team has
 * broken a checkpoint than after. The planner doesn't work it out: the map build (the
 * super-splat3 repo) writes the counts of every pixel of floor into the map's count image, team
 * 0's half left of team 1's, each as wide as the map's cutout at one pixel per map pixel.
 */

/** What a count image tells of a pixel for one team. */
export interface PixelCounts {
	/** The count before and after the team has broken a checkpoint. */
	counts: [beforeCheckpoint: number, afterCheckpoint: number];
	/** How much of the pixel is floor a carrier stands on, 0 to 1. */
	share: number;
}

/**
 * A count is stored doubled, which leaves the lowest bit unused: a browser may flip that one in
 * what it hands out of a canvas (Brave does, against fingerprinting).
 */
const IMAGE_COUNT_STEP = 2;

/**
 * The red, green and blue of a count image's pixel: the two counts and the share. What the map
 * build writes.
 * @internal
 */
export function toImagePixel({
	counts,
	share,
}: PixelCounts): [number, number, number] {
	return [
		counts[0] * IMAGE_COUNT_STEP,
		counts[1] * IMAGE_COUNT_STEP,
		Math.round(share * 255),
	];
}

/** What a count image's pixel holds, see {@link toImagePixel}. */
export function fromImagePixel(
	red: number,
	green: number,
	blue: number,
): PixelCounts {
	return {
		counts: [
			Math.floor(red / IMAGE_COUNT_STEP),
			Math.floor(green / IMAGE_COUNT_STEP),
		],
		share: blue / 255,
	};
}

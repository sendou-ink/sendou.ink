/**
 * The days of the year when the site's logo dresses up, and what it wears then: Christmas colors with snowfall
 * for the week up to Christmas Day, and on the day a Splatoon game came out the two inks of its cover art with a
 * badge saying which anniversary it is. Only the logo of the site's header does this: its tile (feed, changelog
 * image) and the favicon stay as they are.
 */

import { TZDate } from "@date-fns/tz";
import type { WaveLogoDress } from "./WaveLogo";

const DECEMBER = 11;
const CHRISTMAS_FIRST_DAY = 18;
const CHRISTMAS_LAST_DAY = 25;

const CHRISTMAS_DRESS: WaveLogoDress = {
	inks: { a: "#F0283C", b: "#23B45B" },
	inksOnLight: { a: "#DC1E34", b: "#128A3E" },
	deepInk: "#02260F",
	hasSnowfall: true,
};

// the first release anywhere. The inks are the cover art's two, with the one too dark for a dark page or too pale
// for a light one adjusted for that page
const GAME_LAUNCHES: Array<{
	year: number;
	month: number;
	day: number;
	dress: WaveLogoDress;
}> = [
	{
		year: 2015,
		month: 4,
		day: 28,
		dress: {
			inks: { a: "#EB7D1C", b: "#3D55F2" },
			inksOnLight: { a: "#DB6A0B", b: "#172EC5" },
			hasSnowfall: false,
		},
	},
	{
		year: 2017,
		month: 6,
		day: 21,
		dress: {
			inks: { a: "#FD1C94", b: "#01E943" },
			inksOnLight: { a: "#F0128A", b: "#00A830" },
			deepInk: "#01300F",
			hasSnowfall: false,
		},
	},
	{
		year: 2022,
		month: 8,
		day: 9,
		dress: {
			inks: { a: "#F7EB28", b: "#4B4DF5" },
			inksOnLight: { a: "#C4A000", b: "#2426E3" },
			hasSnowfall: false,
		},
	},
];

const ORDINAL_SUFFIXES: Record<string, string> = {
	one: "st",
	two: "nd",
	few: "rd",
	other: "th",
};
const ordinalRules = new Intl.PluralRules("en", { type: "ordinal" });

/**
 * What the logo wears at `now` on the calendar of `timezone` (UTC when it is not known), null on an ordinary day.
 * `badge` is the text to show next to it, e.g. "10th" on the day a game turns ten.
 */
export function at(
	now: Date,
	timezone: string | null,
): { dress: WaveLogoDress; badge: string | null } | null {
	const local = new TZDate(now, timezone ?? "UTC");
	const month = local.getMonth();
	const day = local.getDate();

	if (
		month === DECEMBER &&
		day >= CHRISTMAS_FIRST_DAY &&
		day <= CHRISTMAS_LAST_DAY
	) {
		return { dress: CHRISTMAS_DRESS, badge: null };
	}

	const launch = GAME_LAUNCHES.find(
		(candidate) =>
			candidate.month === month &&
			candidate.day === day &&
			candidate.year < local.getFullYear(),
	);
	if (!launch) return null;

	return {
		dress: launch.dress,
		badge: ordinal(local.getFullYear() - launch.year),
	};
}

function ordinal(count: number) {
	return `${count}${ORDINAL_SUFFIXES[ordinalRules.select(count)]}`;
}

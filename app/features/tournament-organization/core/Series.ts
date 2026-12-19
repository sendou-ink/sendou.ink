/**
 * Which series of an organization an event belongs to, decided by its name: an event belongs to a series
 * when its name contains one of the series' `substringMatches`. When the names of two series overlap
 * ("Teacup" and "Teacup Specials") the event belongs to the more specific one only.
 */

import * as R from "remeda";

/** Substrings an event name must contain one of (`include`) and none of (`exclude`) to belong to a series. */
export interface EventNameFilter {
	include: string[];
	exclude: string[];
}

/**
 * The series the event belongs to: of the series whose substring appears in the event's name, the one
 * with the longest matching substring, so "Teacup Specials #3" belongs to "Teacup Specials" and not "Teacup".
 * On a tie the first one wins.
 */
export function findByEventName<T extends { substringMatches: string[] }>({
	series,
	eventName,
}: {
	series: T[];
	eventName: string;
}) {
	const eventNameLower = eventName.toLowerCase();

	let best: { series: T; matchLength: number } | undefined;
	for (const oneSeries of series) {
		for (const substringMatch of oneSeries.substringMatches) {
			const substringLower = substringMatch.toLowerCase();
			if (!eventNameLower.includes(substringLower)) continue;

			if (!best || substringLower.length > best.matchLength) {
				best = { series: oneSeries, matchLength: substringLower.length };
			}
		}
	}

	return best?.series;
}

/**
 * Which event names belong to the series, given every series of its organization (the series itself
 * included or not): its own substrings, minus the events of more specific series, i.e. the substrings
 * of other series that contain one of its own ("teacup specials" is excluded from "teacup").
 * The SQL counterpart is `calendarEventNameMatchesSeries`.
 */
export function eventNameFilter({
	series,
	organizationSeries,
}: {
	series: { substringMatches: string[] };
	organizationSeries: Array<{ substringMatches: string[] }>;
}): EventNameFilter {
	const include = R.unique(
		series.substringMatches.map((substring) => substring.toLowerCase()),
	);

	const exclude = R.unique(
		organizationSeries
			.flatMap((other) => other.substringMatches)
			.map((substring) => substring.toLowerCase())
			.filter(
				(substring) =>
					!include.includes(substring) &&
					include.some((own) => substring.includes(own)),
			),
	);

	return { include, exclude };
}

/** Whether the event belongs to the series, see {@link eventNameFilter}. */
export function matchesEventName({
	series,
	organizationSeries,
	eventName,
}: {
	series: { substringMatches: string[] };
	organizationSeries: Array<{ substringMatches: string[] }>;
	eventName: string;
}) {
	const { include, exclude } = eventNameFilter({ series, organizationSeries });
	const eventNameLower = eventName.toLowerCase();

	return (
		include.some((substring) => eventNameLower.includes(substring)) &&
		!exclude.some((substring) => eventNameLower.includes(substring))
	);
}

/**
 * Events as the calendar lists them (`CalendarEvent` of `calendar-types.ts`): calendar events and tournaments alike,
 * each start time of a multi-day event its own entry. Their tags (some picked by the organizer, some derived),
 * the calendar's filters splitting them into shown and hidden, their order within a time and the dates an event can
 * be given.
 */
import { TZDate } from "@date-fns/tz";
import { isWeekend } from "date-fns";
import * as R from "remeda";
import * as v from "valibot";
import {
	BEST_TIER_NUMBER,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import { gamesShort, versusShort } from "~/modules/in-game-lists/games";
import { modesShortWithSpecial } from "~/modules/in-game-lists/modes";
import { assertType } from "~/utils/types";
import { CALENDAR_EVENT } from "../calendar-constants";
import { calendarFiltersSearchParamsSchema } from "../calendar-schemas";
import type {
	CalendarEvent,
	CalendarEventTag,
	CalendarFilters,
	GroupedCalendarEvents,
} from "../calendar-types";

const MEMBERS_PER_TEAM_BY_VERSUS_TAG = {
	ONES: 1,
	DUOS: 2,
	TRIOS: 3,
} as const satisfies Partial<Record<CalendarEventTag, number>>;

type VersusTag = keyof typeof MEMBERS_PER_TEAM_BY_VERSUS_TAG;

/** Every filter of the calendar, the keys of `CalendarFilters`. */
export const FILTERS_KEYS = [
	"preferredStartTime",
	"tagsIncluded",
	"tagsExcluded",
	"isSendou",
	"isRanked",
	"hasTrophy",
	"games",
	"orgsIncluded",
	"orgsExcluded",
	"authorIdsExcluded",
	"modes",
	"modesExact",
	"minTeamCount",
	"minTier",
	"maxTier",
	"preferredVersus",
] as const;

assertType<(typeof FILTERS_KEYS)[number], keyof CalendarFilters>();
assertType<keyof CalendarFilters, (typeof FILTERS_KEYS)[number]>();

/** Whether the tag tells the team size (1v1, 2v2 or 3v3). Tournaments never store these, their tag is derived from `minMembersPerTeam` via {@link versusTag}. */
export function isVersusTag(tag: CalendarEventTag): tag is VersusTag {
	return Object.hasOwn(MEMBERS_PER_TEAM_BY_VERSUS_TAG, tag);
}

/** Whether no event stores the tag, it's derived instead: LEAGUE from the league setting, LAN from having a venue. */
export function isDerivedTag(tag: CalendarEventTag): tag is "LEAGUE" | "LAN" {
	return tag === "LEAGUE" || tag === "LAN";
}

/** Tags an organizer picks by hand, every tag but the {@link isDerivedTag derived} ones. */
export const PICKABLE_TAGS = CALENDAR_EVENT.TAGS.filter(
	(tag) => !isDerivedTag(tag),
);

/** The tag telling the team size of a tournament with the given minimum members per team, null for 4v4. */
export function versusTag(minMembersPerTeam: number): VersusTag | null {
	for (const [tag, membersPerTeam] of Object.entries(
		MEMBERS_PER_TEAM_BY_VERSUS_TAG,
	)) {
		if (membersPerTeam === minMembersPerTeam) return tag as VersusTag;
	}

	return null;
}

/** Biggest first: sorts events by their team count weighted by team size, so a 4v4 of 16 teams beats a 1v1 of 32 players. */
export function compareByTeamCount(a: CalendarEvent, b: CalendarEvent) {
	return b.normalizedTeamCount - a.normalizedTeamCount;
}

/** Earliest date an event can be given: the release of Splatoon, the first game. */
export function earliestDate() {
	return new Date(Date.UTC(2015, 4, 28));
}

/** Latest date an event can be given: a year from now. */
export function latestDate() {
	const result = new Date();
	result.setFullYear(result.getFullYear() + 1);
	return result;
}

/** Default empty calendar filters, the fallbacks of {@link calendarFiltersSearchParamsSchema}. */
export function defaultFilters(): CalendarFilters {
	return R.clone(v.parse(calendarFiltersSearchParamsSchema, {}));
}

const defaultFiltersString = filtersToString(defaultFilters());

/** Whether the filters equal the defaults. */
export function isDefaultFilters(filters: CalendarFilters): boolean {
	return filtersToString(filters) === defaultFiltersString;
}

function filtersToString(filters: CalendarFilters): string {
	let result = "";

	for (const key of FILTERS_KEYS) {
		result += `${key}-${filters[key]};`;
	}

	return result;
}

/** Splits each group's events into shown (matching every set filter) and hidden. */
export function applyFilters(
	events: {
		at: number;
		events: Array<CalendarEvent>;
	}[],
	filters: CalendarFilters,
): Array<GroupedCalendarEvents> {
	return events.map((eventTime) => {
		const shown: CalendarEvent[] = [];
		const hidden: CalendarEvent[] = [];

		for (const calendarEvent of eventTime.events) {
			let isHidden = false;
			for (const key of FILTERS_KEYS) {
				if (!matchesFilter(calendarEvent, eventTime.at, key, filters)) {
					isHidden = true;
					break;
				}
			}
			if (isHidden) {
				hidden.push(calendarEvent);
				continue;
			}

			shown.push(calendarEvent);
		}

		return {
			at: eventTime.at,
			events: {
				shown,
				hidden,
			},
		};
	});
}

function matchesFilter(
	event: CalendarEvent,
	startTime: number,
	key: keyof CalendarFilters,
	filters: CalendarFilters,
): boolean {
	switch (key) {
		case "preferredStartTime": {
			const preferredStartTime = filters[key];
			if (preferredStartTime === "ANY") {
				return true;
			}

			const timeZone =
				preferredStartTime === "EU"
					? "Europe/Paris"
					: preferredStartTime === "NA"
						? "America/Winnipeg"
						: "Australia/Perth";

			const tzDate = new TZDate(startTime, timeZone);

			if (isWeekend(tzDate)) {
				return tzDate.getHours() >= 10 && tzDate.getHours() <= 24;
			}

			return tzDate.getHours() >= 16 && tzDate.getHours() <= 23;
		}
		case "isSendou": {
			if (filters[key] !== true) {
				return true;
			}

			return event.isRanked !== null;
		}
		case "isRanked": {
			if (filters[key] !== true) {
				return true;
			}

			return event.isRanked === true;
		}
		case "hasTrophy": {
			if (filters[key] !== true) {
				return true;
			}

			return event.trophyId !== null;
		}
		case "tagsIncluded": {
			const tags = filters[key];
			if (tags.length === 0) {
				return true;
			}

			return tagsWithVenue(event).some((tag) => tags.includes(tag));
		}
		case "tagsExcluded": {
			const tags = filters[key];
			if (tags.length === 0) {
				return true;
			}

			return !tagsWithVenue(event).some((tag) => tags.includes(tag));
		}
		case "games": {
			const games = filters[key];
			if (!games.length || games.length === gamesShort.length) {
				return true;
			}
			const isSplatoonOne = event.tags.includes("S1");
			const isSplatoonTwo = event.tags.includes("S2");
			const isSplatoonThree = !isSplatoonOne && !isSplatoonTwo;

			for (const game of games) {
				if (game === "S1" && isSplatoonOne) {
					return true;
				}
				if (game === "S2" && isSplatoonTwo) {
					return true;
				}
				if (game === "S3" && isSplatoonThree) {
					return true;
				}
			}

			return false;
		}
		case "preferredVersus": {
			const preferredVersus = filters[key];
			if (
				!preferredVersus.length ||
				preferredVersus.length === versusShort.length
			) {
				return true;
			}

			const tag = event.tags.find(isVersusTag);
			const membersPerTeam = tag
				? MEMBERS_PER_TEAM_BY_VERSUS_TAG[tag]
				: event.minMembersPerTeam;

			const versus = `${membersPerTeam}v${membersPerTeam}`;

			return preferredVersus.some((preferred) => preferred === versus);
		}
		case "modes": {
			const modes = filters[key];
			if (!modes.length || modes.length === modesShortWithSpecial.length) {
				return true;
			}

			if (!event.modes) {
				return false;
			}

			if (filters.modesExact) {
				return (
					event.modes.length === modes.length &&
					event.modes.every((mode) => modes.includes(mode))
				);
			}

			return event.modes.some((mode) => modes.includes(mode));
		}
		case "modesExact": {
			// handled in the modes filter
			return true;
		}
		case "minTeamCount": {
			const minTeamCount = filters[key];
			if (minTeamCount === 0) {
				return true;
			}

			return event.teamsCount >= minTeamCount;
		}
		case "minTier": {
			const { minTier, maxTier } = filters;
			if (minTier === BEST_TIER_NUMBER && maxTier === WORST_TIER_NUMBER) {
				return true;
			}

			const tier = event.tier ?? event.tentativeTier;
			if (tier === null) {
				return false;
			}

			return tier >= minTier && tier <= maxTier;
		}
		case "maxTier": {
			// handled in the minTier filter
			return true;
		}
		case "orgsIncluded": {
			const orgsIncluded = filters[key];
			if (orgsIncluded.length === 0) {
				return true;
			}

			const org = event.organization;

			if (!org) {
				return false;
			}

			return orgsIncluded.some((orgName) =>
				orgNameMatches({ orgName: org.name, value: orgName }),
			);
		}
		case "orgsExcluded": {
			const orgsExcluded = filters[key];
			if (orgsExcluded.length === 0) {
				return true;
			}

			const org = event.organization;

			if (!org) {
				return true;
			}

			return !orgsExcluded.some((orgName) =>
				orgNameMatches({ orgName: org.name, value: orgName }),
			);
		}
		case "authorIdsExcluded": {
			const authorIds = filters[key];
			if (authorIds.length === 0) {
				return true;
			}

			return !authorIds.some((id) => event.authorId === id);
		}
	}
}

function orgNameMatches({
	orgName,
	value,
}: {
	orgName: string;
	value: string;
}) {
	return orgName.trim().toLowerCase() === value.trim().toLowerCase();
}

// a venue is a virtual LAN tag, cards show it as the venue chip instead
function tagsWithVenue(event: CalendarEvent): Array<CalendarEventTag> {
	return event.venue ? [...event.tags, "LAN"] : event.tags;
}

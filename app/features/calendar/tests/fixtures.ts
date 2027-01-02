import type * as v from "valibot";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import type { calendarNewSchema } from "../calendar-new-schemas";
import { defaultBracketsFormValues } from "../calendar-progression-form";

export type CalendarNewFormValues = v.InferOutput<typeof calendarNewSchema>;

/** Every field of the calendar new form filled in for a tournament starting in a week, override what the test is about. */
export function calendarNewFormValues(
	overrides: Partial<CalendarNewFormValues> = {},
): CalendarNewFormValues {
	return {
		toToolsEnabled: true,
		name: "In The Zone",
		description: "",
		organizationId: "",
		rules: "",
		isLan: false,
		venueAddress: null,
		venueName: "",
		venueTimezone: null,
		date: [],
		startTime: Temporal.Now.instant().add({ hours: 7 * 24 }),
		bracketUrl: "",
		discordInviteCode: "",
		tags: [],
		badges: [],
		trophyId: null,
		avatarImgId: null,
		regClosesAt: null,
		minMembersPerTeam: "4",
		maxMembersPerTeam: undefined,
		mapPickingStyle: "TO",
		teamPickModes: [],
		teamPickCounts: [],
		teamPickPool: "SENDOUQ",
		pool: new MapPool({ TW: [], SZ: [1], TC: [], RM: [], CB: [] }).serialized,
		...defaultBracketsFormValues(),
		isRanked: true,
		enableSubs: true,
		autonomousSubs: true,
		requireInGameNames: false,
		helpdeskEnabled: false,
		helpdeskReadBeforeAsking: null,
		isInvitational: false,
		isTest: false,
		isLeague: false,
		isDraft: false,
		...overrides,
	};
}

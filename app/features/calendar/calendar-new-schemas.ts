import { addMilliseconds } from "date-fns";
import * as v from "valibot";
import type { TeamPickSettings } from "~/db/tables-json";
import { HELPDESK_POST } from "~/features/helpdesk/helpdesk-constants";
import { TIMEZONES } from "~/features/lfg/lfg-constants";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import {
	TEAM_PICK_POOLS,
	TOURNAMENT,
} from "~/features/tournament/tournament-constants";
import {
	addressSearchOptional,
	array,
	badges,
	checkboxGroup,
	customField,
	datetime,
	datetimeOptional,
	hidden,
	idConstantOptional,
	image,
	mapPoolOptional,
	numberFieldOptional,
	radioGroup,
	selectDynamicOptional,
	textAreaOptional,
	textField,
	textFieldOptional,
	toggle,
} from "~/form/fields";
import type { FormStepDefinition } from "~/form/types";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { id, modeShort, superRefine, type ValidationCtx } from "~/utils/schema";
import { CALENDAR_EVENT } from "./calendar-constants";
import {
	type BracketFormValue,
	bracketsFormField,
	progressionFormField,
	shiftBracketStartTimes,
	validateBracketProgressionFormValues,
} from "./calendar-progression-form";
import type { CalendarEventTag } from "./calendar-types";
import { calendarEventMaxDate, calendarEventMinDate } from "./calendar-utils";
import * as CalendarEvent from "./core/CalendarEvent";

/** The `tags` field as rendered for tournaments, their team size tag is derived from their settings instead. */
export const tournamentTagsField = checkboxGroup({
	label: "labels.tags",
	items: tagItems(
		CalendarEvent.PICKABLE_TAGS.filter(
			(tag) => !CalendarEvent.isVersusTag(tag),
		),
	),
});

/** Single date row of the {@link calendarNewBaseSchema} `date` array (calendar events). */
const calendarEventDateField = datetime({
	label: "labels.date",
	min: calendarEventMinDate,
	max: calendarEventMaxDate,
});

// extracted so the literal item values don't widen to `string` in the object's inferred value type
const mapPickingStyleField = radioGroup({
	label: "labels.mapPickingStyle",
	variant: "chip",
	items: [
		{ value: "TO", label: "options.mapPickingStyle.TO" },
		{ value: "AUTO", label: "options.mapPickingStyle.AUTO" },
	],
});

const teamPickModesField = checkboxGroup({
	label: "labels.teamPickModes",
	items: modesShort.map((mode) => ({
		value: mode,
		label: `modes.${mode}` as const,
	})),
});

const teamPickPoolField = radioGroup({
	label: "labels.teamPickPool",
	items: TEAM_PICK_POOLS.map((pool) => ({
		value: pool,
		label: `options.teamPickPool.${pool}` as const,
	})),
});

/** How many maps a team picks per mode, one entry per picked mode. */
export type TeamPickCountsFormValue = Array<{ mode: ModeShort; count: number }>;

const teamPickCountsField = customField(
	{ initialValue: [] as TeamPickCountsFormValue },
	v.array(
		v.object({
			mode: modeShort,
			count: v.pipe(v.number(), v.integer()),
		}),
	),
);

export const calendarNewBaseSchema = v.object({
	// discriminates between a calendar event and a tournament; seeded from the loader, no visible control
	toToolsEnabled: hidden(v.boolean(), false),
	eventToEditId: idConstantOptional(),
	tournamentToCopyId: idConstantOptional(),
	name: textField({
		label: "labels.name",
		minLength: CALENDAR_EVENT.NAME_MIN_LENGTH,
		maxLength: CALENDAR_EVENT.NAME_MAX_LENGTH,
	}),
	description: textAreaOptional({
		label: "labels.description",
		maxLength: CALENDAR_EVENT.DESCRIPTION_MAX_LENGTH,
	}),
	organizationId: selectDynamicOptional({ label: "labels.organization" }),
	// an event with a venue is a LAN, the venue fields are only rendered (and validated) when this is on
	isLan: toggle({ label: "labels.isLan" }),
	venueAddress: addressSearchOptional({ label: "labels.venueAddress" }),
	venueName: textFieldOptional({
		label: "labels.venueName",
		bottomText: "bottomTexts.venueName",
		maxLength: CALENDAR_EVENT.VENUE_NAME_MAX_LENGTH,
	}),
	venueTimezone: selectDynamicOptional({
		label: "labels.venueTimezone",
		searchable: true,
	}),
	rules: textAreaOptional({
		label: "labels.rules",
		bottomText: "bottomTexts.bioMarkdown",
		maxLength: CALENDAR_EVENT.RULES_MAX_LENGTH,
	}),
	// calendar events span multiple dates, tournaments have exactly one (`startTime`); only the
	// relevant field is rendered, `calendarNewSyncRefine` enforces the right one per type
	date: array({
		label: "labels.dates",
		max: CALENDAR_EVENT.MAX_AMOUNT_OF_DATES,
		field: calendarEventDateField,
	}),
	startTime: datetimeOptional({
		label: "labels.date",
		bottomText: "bottomTexts.tournamentStartTime",
		min: calendarEventMinDate,
		max: calendarEventMaxDate,
	}),
	bracketUrl: textFieldOptional({
		label: "labels.bracketUrl",
		maxLength: CALENDAR_EVENT.BRACKET_URL_MAX_LENGTH,
		validate: "url",
	}),
	discordInviteCode: textFieldOptional({
		label: "labels.discordInvite",
		maxLength: CALENDAR_EVENT.DISCORD_INVITE_CODE_MAX_LENGTH,
		leftAddon: "https://discord.gg/",
		inputMode: "url",
	}),
	tags: checkboxGroup({
		label: "labels.tags",
		items: tagItems(CalendarEvent.PICKABLE_TAGS),
	}),
	badges: badges({ label: "labels.badges", maxCount: 50 }),
	trophyId: customField({ initialValue: null }, v.nullish(id)),
	avatarImgId: image({
		label: "labels.logo",
		bottomText: "bottomTexts.avatarValidation",
		autoValidate: true,
	}),
	regClosesAt: datetimeOptional({
		label: "labels.regClosesAt",
		bottomText: "bottomTexts.regClosesAtDate",
		min: calendarEventMinDate,
		max: calendarEventMaxDate,
	}),
	minMembersPerTeam: radioGroup({
		label: "labels.playersCount",
		variant: "chip",
		items: [4, 3, 2, 1].map((count) => ({
			value: String(count),
			label: () => `${count}v${count}`,
		})),
	}),
	maxMembersPerTeam: numberFieldOptional({
		label: "labels.maxTeamSize",
		bottomText: "bottomTexts.maxTeamSize",
	}),
	mapPickingStyle: mapPickingStyleField,
	teamPickModes: teamPickModesField,
	teamPickCounts: teamPickCountsField,
	teamPickPool: teamPickPoolField,
	// organizer's map pool: of a calendar event, a "TO" tournament or the custom pool of a team picked one
	pool: mapPoolOptional({ label: "labels.mapPool" }),
	// only rendered (and validated) for tournaments, calendar events keep the empty initial values
	brackets: bracketsFormField,
	progression: progressionFormField,
	isRanked: toggle({
		label: "labels.ranked",
		bottomText: "bottomTexts.ranked",
	}),
	enableNoScreenToggle: toggle({
		label: "labels.splattercolorScreenToggle",
		bottomText: "bottomTexts.splattercolorScreen",
	}),
	enableSubs: toggle({
		label: "labels.lfgTab",
		bottomText: "bottomTexts.lfgTab",
	}),
	autonomousSubs: toggle({
		label: "labels.autonomousSubs",
		bottomText: "bottomTexts.autonomousSubs",
	}),
	requireInGameNames: toggle({
		label: "labels.requireInGameNames",
		bottomText: "bottomTexts.requireInGameNames",
	}),
	helpdeskEnabled: toggle({
		label: "labels.helpdeskEnabled",
		bottomText: "bottomTexts.helpdeskEnabled",
	}),
	helpdeskReadBeforeAsking: textAreaOptional({
		label: "labels.helpdeskReadBeforeAsking",
		bottomText: "bottomTexts.helpdeskReadBeforeAsking",
		maxLength: HELPDESK_POST.READ_BEFORE_ASKING_MAX_LENGTH,
	}),
	isInvitational: toggle({
		label: "labels.invitational",
		bottomText: "bottomTexts.invitational",
	}),
	isTest: toggle({ label: "labels.test", bottomText: "bottomTexts.test" }),
	isLeague: toggle({
		label: "labels.league",
		bottomText: "bottomTexts.league",
	}),
	isDraft: toggle({
		label: "labels.draft",
		bottomText: "bottomTexts.draftInfo",
	}),
});

/** {@link calendarNewBaseSchema} with its cross-field rules, so the form catches e.g. bracket progression errors before submitting. */
export const calendarNewSchema = v.pipe(
	calendarNewBaseSchema,
	superRefine(calendarNewSyncRefine),
);

/** Steps of the tournament form. Calendar events use a single page. */
export const TOURNAMENT_FORM_STEPS: ReadonlyArray<
	FormStepDefinition<keyof typeof calendarNewBaseSchema.entries>
> = [
	{
		name: "basics",
		label: "steps.tournament.basics",
		fields: [
			"name",
			"isLan",
			"venueAddress",
			"venueName",
			"venueTimezone",
			"startTime",
			"regClosesAt",
			"organizationId",
			"description",
			"rules",
			"avatarImgId",
			"discordInviteCode",
			"tags",
		],
	},
	{
		name: "teams",
		label: "steps.tournament.teams",
		fields: [
			"minMembersPerTeam",
			"maxMembersPerTeam",
			"isInvitational",
			"requireInGameNames",
			"enableSubs",
			"autonomousSubs",
			"enableNoScreenToggle",
			"helpdeskEnabled",
			"helpdeskReadBeforeAsking",
			"isRanked",
			"isLeague",
			"isTest",
			"isDraft",
		],
	},
	{
		name: "maps",
		label: "steps.tournament.maps",
		fields: [
			"mapPickingStyle",
			"teamPickModes",
			"teamPickCounts",
			"teamPickPool",
			"pool",
		],
	},
	{
		name: "format",
		label: "steps.tournament.format",
		fields: ["brackets", "progression"],
	},
	{
		name: "prizes",
		label: "steps.tournament.prizes",
		fields: ["badges", "trophyId"],
	},
];

function tagItems<T extends CalendarEventTag>(tags: Array<T>) {
	return tags.map((tag) => ({
		value: tag,
		label: `options.tag.${tag}` as const,
	}));
}

function calendarNewSyncRefine(
	data: v.InferOutput<typeof calendarNewBaseSchema>,
	ctx: ValidationCtx,
) {
	// a calendar event needs at least one date; a tournament needs its single start time
	if (!data.toToolsEnabled && data.date.length < 1) {
		ctx.addIssue({
			path: ["date"],
			message: "forms:errors.required",
		});
	}

	if (data.toToolsEnabled && !data.startTime) {
		ctx.addIssue({
			path: ["startTime"],
			message: "forms:errors.required",
		});
	}

	if (data.isLan) {
		validateVenue(data, ctx);
	}

	// a calendar event needs a bracket URL; tournaments default to sendou.ink in the action
	if (!data.toToolsEnabled && !data.bracketUrl) {
		ctx.addIssue({
			path: ["bracketUrl"],
			message: "forms:errors.bracketUrlRequired",
		});
	}

	if (data.toToolsEnabled) {
		if (data.brackets.length === 0) {
			ctx.addIssue({
				path: ["brackets"],
				message: "forms:errors.bracketProgressionRequired",
			});
		} else {
			validateBracketProgressionFormValues(
				data.brackets,
				data.progression,
				ctx,
			);
			validateBracketStartTimes(data, ctx);
		}
	}

	if (
		data.toToolsEnabled &&
		!data.isInvitational &&
		data.startTime &&
		data.regClosesAt &&
		data.regClosesAt > data.startTime
	) {
		ctx.addIssue({
			path: ["regClosesAt"],
			message: "forms:errors.regClosesAfterTournamentStart",
		});
	}

	if (data.toToolsEnabled && data.mapPickingStyle === "AUTO") {
		validateTeamPick(data, ctx);
	}

	if (
		data.toToolsEnabled &&
		data.mapPickingStyle === "TO" &&
		(!data.pool || MapPool.toDbList(data.pool).length === 0)
	) {
		ctx.addIssue({
			path: ["pool"],
			message: "forms:errors.mapPoolRequired",
		});
	}

	if (data.trophyId && data.badges.length > 0) {
		ctx.addIssue({
			path: ["badges"],
			message: "forms:errors.trophyWithBadges",
		});
	}

	if (
		data.toToolsEnabled &&
		data.minMembersPerTeam === "4" &&
		data.maxMembersPerTeam &&
		(data.maxMembersPerTeam < 4 ||
			data.maxMembersPerTeam > TOURNAMENT.MAX_MEMBERS_PER_TEAM_UPPER_LIMIT)
	) {
		ctx.addIssue({
			path: ["maxMembersPerTeam"],
			message: "forms:errors.maxMembersRange",
		});
	}
}

function validateVenue(
	data: Pick<
		v.InferOutput<typeof calendarNewBaseSchema>,
		"venueAddress" | "venueName" | "venueTimezone"
	>,
	ctx: ValidationCtx,
) {
	if (!data.venueAddress) {
		ctx.addIssue({
			path: ["venueAddress"],
			message: "forms:errors.required",
		});
	}

	if (!data.venueName) {
		ctx.addIssue({
			path: ["venueName"],
			message: "forms:errors.required",
		});
	}

	if (!data.venueTimezone || !TIMEZONES.includes(data.venueTimezone)) {
		ctx.addIssue({
			path: ["venueTimezone"],
			message: "forms:errors.required",
		});
	}
}

function validateBracketStartTimes(
	data: Pick<
		v.InferOutput<typeof calendarNewBaseSchema>,
		"startTime" | "brackets" | "progression"
	>,
	ctx: ValidationCtx,
) {
	if (!data.startTime) return;

	for (const [bracketIdx, bracket] of data.brackets.entries()) {
		const isFollowUp =
			bracketIdx > 0 && data.progression[bracketIdx]?.source === "BRACKET";
		if (!isFollowUp || !bracket.startTime) continue;

		if (bracket.startTime < data.startTime) {
			ctx.addIssue({
				path: ["brackets", bracketIdx, "startTime"],
				message: "forms:errors.bracketStartBeforeTournamentStart",
			});
		}
	}
}

function validateTeamPick(
	data: Pick<
		v.InferOutput<typeof calendarNewBaseSchema>,
		"teamPickModes" | "teamPickCounts" | "teamPickPool" | "pool"
	>,
	ctx: ValidationCtx,
) {
	if (data.teamPickModes.length === 0) {
		ctx.addIssue({
			path: ["teamPickModes"],
			message: "forms:errors.teamPick.noModes",
		});
		return;
	}

	const teamPick = teamPickSettingsFromFormValues(data);
	const pool = TeamPick.effectivePool(teamPick, customTeamPickPool(data));

	if (
		teamPick.pool === "CUSTOM" &&
		TeamPick.poolShortfalls(teamPick, pool).length > 0
	) {
		ctx.addIssue({
			path: ["pool"],
			message: "forms:errors.teamPick.poolTooSmall",
		});
		return;
	}

	const countOutOfRange = teamPick.modes.some(
		({ mode, count }) => count < 1 || count > TeamPick.maxCount(pool, mode),
	);
	if (countOutOfRange) {
		ctx.addIssue({
			path: ["teamPickCounts"],
			message: "forms:errors.teamPick.countOutOfRange",
		});
	}
}

/** Zone the times of the form are entered in: a LAN's venue zone, `null` (browser's own) otherwise. */
export function venueTimeZoneFromFormValues(values: Record<string, unknown>) {
	if (!values.isLan) return null;

	const timeZone = values.venueTimezone;
	return typeof timeZone === "string" && TIMEZONES.includes(timeZone)
		? timeZone
		: null;
}

/** The venue the form values describe, `null` for an online event. */
export function venueFromFormValues(
	data: Pick<
		v.InferOutput<typeof calendarNewBaseSchema>,
		"isLan" | "venueAddress" | "venueName" | "venueTimezone"
	>,
) {
	if (
		!data.isLan ||
		!data.venueAddress ||
		!data.venueName ||
		!data.venueTimezone
	) {
		return null;
	}

	return {
		name: data.venueName,
		address: data.venueAddress.address,
		city: data.venueAddress.city,
		countryCode: data.venueAddress.countryCode,
		latitude: data.venueAddress.latitude,
		longitude: data.venueAddress.longitude,
		timezone: data.venueTimezone,
	};
}

/** A venue name that wasn't typed by the TO: copied from the copied tournament or filled in from a picked place. */
export interface FilledVenueName {
	name: string;
	isCopied: boolean;
}

/**
 * Venue name after an address is picked. A filled in name follows the picked place, one the TO typed is kept.
 * A copied name belonged to another venue, so an address without a place name clears it.
 */
export function venueNameAfterAddressPick({
	currentName,
	filledName,
	placeName,
}: {
	currentName: string;
	filledName: FilledVenueName;
	placeName: string | null;
}): { name: string; filledName: FilledVenueName } {
	const isFilledIn = !currentName || currentName === filledName.name;

	if (placeName) {
		return {
			name: isFilledIn ? placeName : currentName,
			filledName: { name: placeName, isCopied: false },
		};
	}

	if (filledName.isCopied) {
		return {
			name: isFilledIn ? "" : currentName,
			filledName: { name: "", isCopied: false },
		};
	}

	return { name: currentName, filledName };
}

/** Team pick settings the form values describe, a picked mode without a count gets the default one. */
export function teamPickSettingsFromFormValues(data: {
	teamPickModes: ModeShort[];
	teamPickCounts: TeamPickCountsFormValue;
	teamPickPool: TeamPickSettings["pool"];
}): TeamPickSettings {
	const modes = TeamPick.sortModes(data.teamPickModes);
	const defaultCount = TeamPick.defaultCount(modes.length);

	return {
		modes: modes.map((mode) => ({
			mode,
			count:
				data.teamPickCounts.find((count) => count.mode === mode)?.count ??
				defaultCount,
		})),
		pool: data.teamPickPool,
	};
}

/** The custom pool of a team picked tournament, limited to the picked modes. */
export function customTeamPickPool(data: {
	teamPickModes: ModeShort[];
	pool?: string;
}) {
	if (!data.pool) return [];

	return MapPool.toDbList(data.pool).filter((map) =>
		data.teamPickModes.includes(map.mode),
	);
}

/**
 * Registration closing and follow-up bracket start times moved by as much as the tournament start time moved,
 * so they keep their distance to it (e.g. when a copy is moved to its new date). Null if either start time is unset.
 */
export function valuesMovedWithStartTime({
	previousStartTime,
	newStartTime,
	regClosesAt,
	brackets,
}: {
	previousStartTime: unknown;
	newStartTime: unknown;
	regClosesAt: unknown;
	brackets: BracketFormValue[];
}) {
	if (!(previousStartTime instanceof Date) || !(newStartTime instanceof Date)) {
		return null;
	}

	const offsetMs = newStartTime.getTime() - previousStartTime.getTime();

	return {
		regClosesAt:
			regClosesAt instanceof Date
				? addMilliseconds(regClosesAt, offsetMs)
				: regClosesAt,
		brackets: shiftBracketStartTimes(brackets, offsetMs),
	};
}

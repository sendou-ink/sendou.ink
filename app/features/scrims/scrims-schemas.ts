import { add, sub } from "date-fns";
import * as v from "valibot";
import {
	customField,
	datetime,
	dualSelectOptional,
	idConstant,
	mapPoolOptional,
	radioGroupDynamic,
	select,
	selectDynamicOptional,
	selectOptional,
	stageSelect,
	textArea,
	textAreaOptional,
	toggle,
	tournamentSearchOptional,
} from "~/form/fields";
import { modesShort } from "~/modules/in-game-lists/modes";
import { codec } from "~/modules/search-params/search-params";
import {
	date,
	falsyToNull,
	filterOutNullishMembers,
	id,
	noDuplicates,
	preprocess,
	superRefine,
	timeString,
} from "~/utils/schema";
import {
	baseVisibilityField,
	notFoundVisibilityField,
} from "../associations/associations-schemas";
import * as Visibility from "../associations/core/Visibility";
import { LUTI_DIVS, SCRIM } from "./scrims-constants";

const fromUsers = preprocess(
	filterOutNullishMembers,
	v.pipe(
		v.array(id),
		v.minLength(3, "forms:errors.minUsersExcludingYourself"),
		v.maxLength(SCRIM.MAX_PICKUP_SIZE_EXCLUDING_OWNER),
		v.check((users) => noDuplicates(users), "forms:errors.usersMustBeUnique"),
	),
);

export const fromSchema = v.union([
	v.object({ mode: v.literal("PICKUP"), users: fromUsers }),
	v.object({ mode: v.literal("TEAM"), teamId: id }),
]);

/** A scrim request as the request form sends it. */
export const newRequestSchema = v.object({
	scrimPostId: id,
	from: fromSchema,
	message: v.optional(
		preprocess(
			falsyToNull,
			v.nullable(
				v.pipe(v.string(), v.maxLength(SCRIM.REQUEST_MESSAGE_MAX_LENGTH)),
			),
		),
		null,
	),
	at: v.nullish(preprocess(date, v.date())),
});

export const cancelScrimFormSchema = v.object({
	scrimPostId: idConstant(),
	reason: textArea({
		label: "labels.scrimCancelReason",
		bottomText: "bottomTexts.scrimCancelReasonHelp",
		maxLength: SCRIM.CANCEL_REASON_MAX_LENGTH,
	}),
});

export const timeRangeSchema = v.object({
	start: timeString,
	end: timeString,
});

export const divsBaseSchema = v.pipe(
	v.object({
		min: v.nullable(v.picklist(LUTI_DIVS)),
		max: v.nullable(v.picklist(LUTI_DIVS)),
	}),
	v.check((div) => {
		if (!div) return true;

		if (div.max && !div.min) return false;
		if (div.min && !div.max) return false;

		return true;
	}, "forms:errors.divBothOrNeither"),
);

/** @internal */
export const divsSchema = v.pipe(divsBaseSchema, v.transform(normalizeDivs));

function normalizeDivs<T extends { min: string | null; max: string | null }>(
	divs: T,
): T {
	if (!divs.min || !divs.max) return divs;

	const minIndex = LUTI_DIVS.indexOf(divs.min as (typeof LUTI_DIVS)[number]);
	const maxIndex = LUTI_DIVS.indexOf(divs.max as (typeof LUTI_DIVS)[number]);
	if (minIndex === -1 || maxIndex === -1) return divs;

	if (maxIndex > minIndex) {
		return { ...divs, min: divs.max, max: divs.min };
	}

	return divs;
}

export const scrimsFiltersSchema = v.object({
	weekdayTimes: v.fallback(v.nullable(timeRangeSchema), null),
	weekendTimes: v.fallback(v.nullable(timeRangeSchema), null),
	divs: v.fallback(v.nullable(divsSchema), null),
});

export const timeRangeCodec = codec(v.nullable(timeRangeSchema), {
	decode: (encoded) => {
		if (encoded[5] !== "-") return null;

		return { start: encoded.slice(0, 5), end: encoded.slice(6) };
	},
	encode: (timeRange) =>
		timeRange === null ? "" : `${timeRange.start}-${timeRange.end}`,
});

export const divsCodec = codec(v.nullable(divsBaseSchema), {
	decode: (encoded) => {
		const [max, min] = encoded.split("-");

		return normalizeDivs({
			max: max ?? null,
			min: min ?? null,
		});
	},
	encode: (divs) => (divs === null ? "" : `${divs.max}-${divs.min}`),
});

const divsFormField = dualSelectOptional({
	fields: [
		{
			label: "labels.scrimMaxDiv",
			items: LUTI_DIVS.map((div) => ({ label: () => div, value: div })),
		},
		{
			label: "labels.scrimMinDiv",
			items: LUTI_DIVS.map((div) => ({ label: () => div, value: div })),
		},
	],
	validate: {
		func: ([max, min]) => {
			if ((max && !min) || (!max && min)) return false;
			return true;
		},
		message: "errors.divBothOrNeither",
	},
});

export const submitMapListFormSchema = v.pipe(
	v.object({
		scrimPostId: idConstant(),
		source: radioGroupDynamic({
			label: "labels.scrimMapSource",
		}),
		serializedPool: mapPoolOptional({ label: "labels.scrimMapPool" }),
		tournamentId: tournamentSearchOptional({
			label: "labels.scrimMapsTournament",
		}),
	}),
	superRefine((data, ctx) => {
		if (!["POOL", "TOURNAMENT", "FROM_POST"].includes(data.source)) {
			ctx.addIssue({
				path: ["source"],
				message: "forms:errors.required",
			});
		}
		if (data.source === "POOL" && !data.serializedPool) {
			ctx.addIssue({
				path: ["serializedPool"],
				message: "forms:errors.invalidMapPool",
			});
		}
		if (data.source === "TOURNAMENT" && !data.tournamentId) {
			ctx.addIssue({
				path: ["tournamentId"],
				message: "forms:errors.scrimTournamentRequired",
			});
		}
	}),
);

/** A map of a scrim, the one a map action (undo, replay) is taken on. */
export const scrimMapSchema = v.object({
	scrimPostId: id,
	mapId: id,
});

export const reportMapSchema = v.object({
	...scrimMapSchema.entries,
	winnerSide: v.picklist(["ALPHA", "BRAVO"]),
});

export const pickMapFormSchema = v.object({
	scrimPostId: idConstant(),
	mapId: idConstant(),
	mode: select({
		label: "labels.vodMode",
		items: modesShort.map((m) => ({
			label: `modes.${m}` as const,
			value: m,
		})),
	}),
	stageId: stageSelect({ label: "labels.vodStage" }),
});

export const scrimRequestFormSchema = v.object({
	scrimPostId: idConstant(),
	from: customField({ initialValue: null }, fromSchema),
	message: textAreaOptional({
		label: "labels.scrimRequestMessage",
		maxLength: SCRIM.REQUEST_MESSAGE_MAX_LENGTH,
	}),
	at: selectDynamicOptional({
		label: "labels.scrimRequestStartTime",
		bottomText: "bottomTexts.scrimRequestStartTime",
	}),
});

const rangeEndItems = [
	{ label: "options.scrimFlexibility.notFlexible" as const, value: "" },
	{ label: "options.scrimFlexibility.+30min" as const, value: "+30min" },
	{ label: "options.scrimFlexibility.+1hour" as const, value: "+1hour" },
	{ label: "options.scrimFlexibility.+1.5hours" as const, value: "+1.5hours" },
	{ label: "options.scrimFlexibility.+2hours" as const, value: "+2hours" },
	{ label: "options.scrimFlexibility.+2.5hours" as const, value: "+2.5hours" },
	{ label: "options.scrimFlexibility.+3hours" as const, value: "+3hours" },
] as const;

const mapsItems = [
	{ label: "options.scrimMaps.noPreference" as const, value: "NO_PREFERENCE" },
	{ label: "options.scrimMaps.szOnly" as const, value: "SZ" },
	{ label: "options.scrimMaps.rankedOnly" as const, value: "RANKED" },
	{ label: "options.scrimMaps.allModes" as const, value: "ALL" },
	{ label: "options.scrimMaps.tournament" as const, value: "TOURNAMENT" },
] as const;

export const scrimsNewFormSchema = v.pipe(
	v.object({
		at: datetime({
			label: "labels.start",
			bottomText: "bottomTexts.scrimStart",
			min: () => sub(new Date(), { hours: SCRIM.LISTED_HOURS_AFTER_START }),
			max: () => add(new Date(), { days: 15 }),
			minMessage: "errors.dateInPast",
			maxMessage: "errors.dateTooFarInFuture",
		}),
		rangeEnd: selectOptional({
			label: "labels.scrimStartFlexibility",
			bottomText: "bottomTexts.scrimStartFlexibility",
			items: [...rangeEndItems],
		}),
		baseVisibility: baseVisibilityField,
		notFoundVisibility: notFoundVisibilityField,
		divs: divsFormField,
		from: customField({ initialValue: null }, fromSchema),
		postText: textAreaOptional({
			label: "labels.text",
			maxLength: SCRIM.POST_TEXT_MAX_LENGTH,
		}),
		managedByAnyone: toggle({
			label: "labels.scrimManagedByAnyone",
			bottomText: "bottomTexts.scrimManagedByAnyone",
		}),
		maps: select({
			label: "labels.scrimMaps",
			items: [...mapsItems],
		}),
		mapsTournamentId: tournamentSearchOptional({
			label: "labels.scrimMapsTournament",
		}),
	}),
	// a tournament pick is only meaningful when maps come from a tournament, so
	// drop any stale selection instead of erroring on a field that is not rendered
	v.transform((post) =>
		post.maps !== "TOURNAMENT" && post.mapsTournamentId
			? { ...post, mapsTournamentId: null }
			: post,
	),
	superRefine((post, ctx) => {
		if (post.maps === "TOURNAMENT" && !post.mapsTournamentId) {
			ctx.addIssue({
				path: ["mapsTournamentId"],
				message: "forms:errors.tournamentMustBeSelected",
			});
		}

		for (const issue of Visibility.formIssues(post, { startsAt: post.at })) {
			ctx.addIssue(issue);
		}
	}),
);

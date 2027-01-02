import * as v from "valibot";
import { teamCustomUrlSchema } from "~/features/team/team-schemas";
import { ianaTimezone } from "~/features/timezone/timezone-cookie";
import {
	checkboxGroupDynamic,
	datetime,
	hidden,
	idConstant,
	radioGroup,
	select,
	textField,
} from "~/form/fields";
import { id, superRefine, type ValidationCtx } from "~/utils/schema";
import { resolvedTimezoneName } from "~/utils/timezones";
import { AVAILABILITY } from "./availability-constants";

const DAY_MINUTES = 24 * 60;
const MAX_RANGES_PER_DAY = 24;
const MAX_UTC_OFFSET_HOURS = 14;

const dayTimeRangeSchema = v.pipe(
	v.object({
		start: v.pipe(
			v.number(),
			v.integer(),
			v.minValue(0),
			v.maxValue(DAY_MINUTES - 1),
		),
		end: v.pipe(
			v.number(),
			v.integer(),
			v.minValue(1),
			v.maxValue(2 * DAY_MINUTES),
		),
	}),
	v.check((range) => range.end > range.start, "Range must end after it starts"),
	v.check(
		(range) => range.end - range.start <= DAY_MINUTES,
		"Range must be at most a day long",
	),
);

const editorDaySchema = v.object({
	date: v.pipe(
		v.string(),
		v.isoDate(),
		v.check(isInCalendar, "No such day in the calendar"),
	),
	ranges: v.pipe(v.array(dayTimeRangeSchema), v.maxLength(MAX_RANGES_PER_DAY)),
	note: v.pipe(
		v.string(),
		v.trim(),
		v.maxLength(AVAILABILITY.DAY_NOTE_MAX_LENGTH),
	),
});

export const saveWeekSchema = v.object({
	days: v.pipe(v.array(editorDaySchema), v.length(7)),
	/** The editor's timezone, which the days' dates and ranges are wall-clock times in. */
	timezone: v.pipe(ianaTimezone, v.transform(resolvedTimezoneName)),
});

export const saveScheduleVisibilitySchema = v.object({
	sharedWith: checkboxGroupDynamic({
		label: "labels.scheduleSharedWith",
		minLength: 0,
	}),
});

const teamEventDurationItems = [
	{ label: "options.duration.30m" as const, value: "30" },
	{ label: "options.duration.1h" as const, value: "60" },
	{ label: "options.duration.1h30m" as const, value: "90" },
	{ label: "options.duration.2h" as const, value: "120" },
	{ label: "options.duration.2h30m" as const, value: "150" },
	{ label: "options.duration.3h" as const, value: "180" },
	{ label: "options.duration.4h" as const, value: "240" },
	{ label: "options.duration.5h" as const, value: "300" },
	{ label: "options.duration.6h" as const, value: "360" },
] as const;

const teamEventFields = {
	name: textField({
		label: "labels.name",
		maxLength: AVAILABILITY.TEAM_EVENT_NAME_MAX_LENGTH,
	}),
	startsAt: datetime({
		label: "labels.start",
		min: () => Temporal.Now.instant().subtract({ hours: 1 }),
		// end of the next week, the furthest the schedule shows, plus hours of slack for server-side
		// validation running in another timezone than the viewer's (whose week may already have rolled over)
		max: () => {
			const furthestNow = Temporal.Now.zonedDateTimeISO().add({
				weeks: AVAILABILITY.WEEK_HORIZON,
				hours: MAX_UTC_OFFSET_HOURS,
			});

			return furthestNow
				.startOfDay()
				.subtract({ days: furthestNow.dayOfWeek - 1 })
				.add({ hours: MAX_UTC_OFFSET_HOURS })
				.toInstant();
		},
		minMessage: "errors.dateInPast",
		maxMessage: "errors.dateTooFarAway",
	}),
	duration: select({
		label: "labels.duration",
		items: [...teamEventDurationItems],
		initialValue: "60",
	}),
	participants: radioGroup({
		label: "labels.participants",
		items: [
			{ label: "options.participants.all", value: "ALL" },
			{ label: "options.participants.selected", value: "SELECTED" },
		],
	}),
	participantUserIds: checkboxGroupDynamic({
		label: "labels.members",
	}),
};

const validateSelectedParticipants = (
	data: { participants: "ALL" | "SELECTED"; participantUserIds: Array<string> },
	ctx: ValidationCtx,
) => {
	if (
		data.participants === "SELECTED" &&
		data.participantUserIds.length === 0
	) {
		ctx.addIssue({
			path: ["participantUserIds"],
			message: "forms:errors.required",
		});
	}
};

const teamCustomUrlField = () => hidden(teamCustomUrlSchema);

export const addTeamEventSchema = v.pipe(
	v.object({
		customUrl: teamCustomUrlField(),
		...teamEventFields,
	}),
	superRefine((data, ctx) => validateSelectedParticipants(data, ctx)),
);

export const editTeamEventSchema = v.pipe(
	v.object({
		customUrl: teamCustomUrlField(),
		eventId: idConstant(),
		...teamEventFields,
	}),
	superRefine((data, ctx) => validateSelectedParticipants(data, ctx)),
);

export const deleteTeamEventSchema = v.object({
	customUrl: teamCustomUrlSchema,
	eventId: id,
});

/** `v.isoDate()` lets through days like `2027-02-31`. */
function isInCalendar(date: string) {
	try {
		Temporal.PlainDate.from(date);
		return true;
	} catch {
		return false;
	}
}

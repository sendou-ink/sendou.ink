import * as R from "remeda";
import * as v from "valibot";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { timeAgo, timeFromNow } from "~/utils/dates";
import { safeJSONParse } from "~/utils/schema";
import * as CalendarRepository from "../CalendarRepository.server";
import { calendarFiltersSearchParamsSchema } from "../calendar-schemas";
import { calendarSearchParams } from "../calendar-search-params";
import * as CalendarEvent from "../core/CalendarEvent";
import * as ICal from "../core/ICal.server";

/** Could be a parameter in the future. */
const FEED_DAYS = 14;
/** Handles timezone mismatch between server and client. */
const SLACK_HOURS = 12;

export const GET = async ({ request }: HandlerArgs) => {
	const filters = resolveFilters(request);

	const events = await CalendarRepository.findAllBetweenTwoTimestamps({
		startTime: timeAgo({ hours: SLACK_HOURS }),
		endTime: timeFromNow({ days: FEED_DAYS, hours: SLACK_HOURS }),
	});

	const filtered = CalendarEvent.applyFilters(events, filters);

	const shownEvents = filtered.flatMap((eventTime) => eventTime.events.shown);
	if (shownEvents.length === 0) {
		return new Response(null, { status: 204 });
	}

	const iCalData = ICal.feed({
		productId: "sendou.ink/calendar",
		events: shownEvents.map(ICal.fromCalendarEvent),
	});

	if (iCalData === null) {
		return new Response(null, { status: 204 });
	}

	return new Response(iCalData, {
		status: 200,
		headers: {
			"Content-Type": "text/calendar; charset=utf-8",
		},
	});
};

/** Subscribed feed URLs may still carry the pre-FilterBar `filters` JSON param. */
function resolveFilters(request: Request) {
	// biome-ignore lint/plugin: legacy param no current route produces
	const legacyFilters = new URL(request.url).searchParams.get("filters");
	if (legacyFilters !== null) {
		const parsed = v.safeParse(
			calendarFiltersSearchParamsSchema,
			safeJSONParse(legacyFilters),
		);
		if (parsed.success) return parsed.output;
	}

	return R.pick(calendarSearchParams.parse(request), [
		...CalendarEvent.FILTERS_KEYS,
	]);
}

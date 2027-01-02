import {
	type Accessor,
	createContext,
	createMemo,
	createSignal,
	useContext,
} from "solid-js";
import type { EventFormData } from "~/features/calendar/api/calendar-event-queries";
import type { CalendarWeekData } from "~/features/calendar/api/calendar-queries";
import * as CalendarEvent from "~/features/calendar/core/CalendarEvent";

/** The event form of `/calendar/new` (`queries.eventForm`), for the page's fields and steps. */
export const EventFormContext = createContext<Accessor<EventFormData>>();

export function useEventForm() {
	return useContext(EventFormContext);
}

interface CollapsedEvents {
	eventsShown: CalendarWeekData["eventTimes"][number]["events"]["shown"];
	date: {
		from: Temporal.Instant;
		to?: Temporal.Instant;
	};
	hiddenShown: boolean;
	hiddenCount: number;
	onToggleHidden: () => void;
}

/** Hiding/showing calendar events, collapsing adjacent times with only hidden events into one section (10pm - 11pm). */
export function useCollapsableEvents(
	eventTimes: Accessor<CalendarWeekData["eventTimes"]>,
): Accessor<Array<CollapsedEvents>> {
	const [collapsingDisabled, setCollapsingDisabled] = createSignal(false);
	const [shownEventTimes, setShownEventTimes] = createSignal(new Set<number>());

	return createMemo(() => {
		const times = eventTimes();
		const eventsResult: Array<CollapsedEvents> = [];
		const hiddenTimes: Set<number> = new Set();

		for (const [i, eventTime] of times.entries()) {
			if (hiddenTimes.has(eventTime.at.epochMilliseconds)) {
				continue;
			}

			const { containedTimes, date } = !collapsingDisabled()
				? resolveCollapsedDateRange(times, i)
				: {
						containedTimes: new Set<number>().add(
							eventTime.at.epochMilliseconds,
						),
						date: {
							from: eventTime.at,
							to: undefined,
						},
					};

			for (const time of containedTimes) {
				hiddenTimes.add(time);
			}

			const hiddenShown = shownEventTimes().has(eventTime.at.epochMilliseconds);

			eventsResult.push({
				eventsShown: hiddenShown
					? [...eventTime.events.shown, ...eventTime.events.hidden].sort(
							CalendarEvent.compareByTeamCount,
						)
					: eventTime.events.shown,
				date,
				hiddenShown,
				onToggleHidden: () => {
					// a range section uncollapses
					if (containedTimes.size > 1) {
						setCollapsingDisabled(true);
					}
					setShownEventTimes((prev) => {
						const newSet = new Set(prev);
						if (newSet.has(eventTime.at.epochMilliseconds)) {
							for (const time of containedTimes) {
								newSet.delete(time);
							}
						} else {
							for (const time of containedTimes) {
								newSet.add(time);
							}
						}
						return newSet;
					});
				},
				hiddenCount: !date.to
					? eventTime.events.hidden.length
					: times.reduce((acc, cur) => {
							if (
								Temporal.Instant.compare(cur.at, eventTime.at) < 0 ||
								Temporal.Instant.compare(cur.at, date.to) > 0
							) {
								return acc;
							}
							return acc + cur.events.hidden.length;
						}, 0),
			});
		}

		return eventsResult;
	});
}

function resolveCollapsedDateRange(
	eventTimes: CalendarWeekData["eventTimes"],
	forIndex: number,
) {
	if (eventTimes[forIndex].events.shown.length > 0) {
		return {
			containedTimes: new Set<number>().add(
				eventTimes[forIndex].at.epochMilliseconds,
			),
			date: {
				from: eventTimes[forIndex].at,
				to: undefined,
			},
		};
	}

	const containedTimes: Set<number> = new Set();
	let to: Temporal.Instant | undefined;

	for (let j = forIndex + 1; j < eventTimes.length; j++) {
		const eventTime = eventTimes[j];

		if (eventTime.events.shown.length > 0) {
			break;
		}

		to = eventTime.at;
		containedTimes.add(eventTime.at.epochMilliseconds);
	}

	containedTimes.add(eventTimes[forIndex].at.epochMilliseconds);

	if (!to) {
		return {
			containedTimes,
			date: {
				from: eventTimes[forIndex].at,
				to: undefined,
			},
		};
	}

	return {
		containedTimes,
		date: {
			from: eventTimes[forIndex].at,
			to,
		},
	};
}

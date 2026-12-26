import { afterEach, describe, expect, test, vi } from "vitest";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { readQuery } from "~/utils/Test";
import { calendarSearchParams } from "../calendar-search-params";
import * as queries from "./calendar-queries";

const defaultWeek = () =>
	readQuery(() =>
		queries.calendarWeek(calendarSearchParams.parse(new URLSearchParams())),
	);

const eventNames = (data: queries.CalendarWeekData) =>
	data.eventTimes.flatMap((time) => [
		...time.events.shown.map((event) => event.name),
		...time.events.hidden.map((event) => event.name),
	]);

describe("calendarWeek", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	// the client's shown week (local clock) and the query's fetched week (server clock) disagree by a
	// full week around the boundary for users ahead of UTC: in Auckland (UTC+13) Monday 2026-01-12
	// 10:00 is still Sunday 21:00 UTC, so the user sees Jan 12–18 but the query fetched up to ~Jan 13
	test("fetches events for the whole week shown to a user ahead of UTC", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-01-11T21:00:00Z"));

		const author = await UserFactory.createRegular();
		await CalendarEventFactory.create({
			authorId: author.id,
			name: "Midweek Cup",
			tags: null,
			startTimes: [dateToDatabaseTimestamp(new Date("2026-01-14T06:00:00Z"))],
		});

		const data = await defaultWeek();

		expect(eventNames(data)).toContain("Midweek Cup");
	});

	test("control: same event is returned once the server clock reaches the same week", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-01-12T12:00:00Z"));

		const author = await UserFactory.createRegular();
		await CalendarEventFactory.create({
			authorId: author.id,
			name: "Midweek Cup",
			tags: null,
			startTimes: [dateToDatabaseTimestamp(new Date("2026-01-14T06:00:00Z"))],
		});

		const data = await defaultWeek();

		expect(eventNames(data)).toContain("Midweek Cup");
	});

	test("leaves out the events of the next week in the middle of a week", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-01-14T12:00:00Z"));

		const author = await UserFactory.createRegular();
		for (const [name, startTime] of [
			["Sunday Cup", "2026-01-18T22:00:00Z"],
			["Next Week Cup", "2026-01-21T18:00:00Z"],
		]) {
			await CalendarEventFactory.create({
				authorId: author.id,
				name,
				tags: null,
				startTimes: [dateToDatabaseTimestamp(new Date(startTime))],
			});
		}

		const data = await defaultWeek();

		expect(eventNames(data)).toEqual(["Sunday Cup"]);
	});

	test("throws a 404 for more excluded organizations than the filters can have", async () => {
		const thrown = await readQuery(() =>
			queries.calendarWeek({
				...calendarSearchParams.parse(new URLSearchParams()),
				orgsExcluded: Array.from({ length: 11 }, (_, i) => `Org ${i}`),
			}),
		).catch((error: unknown) => error);

		expect((thrown as Response).status).toBe(404);
	});
});

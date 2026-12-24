import { beforeEach, describe, expect, test } from "vitest";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { databaseTimestampNow } from "~/utils/dates";
import { callHandler } from "~/utils/Test";
import { calendarIcalFeed } from "../calendar-urls";
import * as CalendarEvent from "../core/CalendarEvent";
import { GET } from "./calendar.ics";

const DAY = 24 * 60 * 60;
/** How far ahead the feed lists events. */
const FEED_DAYS = 14;

const users = UserFactory.pool();
const authorId = () => users.id(1);

const fetchFeed = (filters = CalendarEvent.defaultFilters()) =>
	callHandler(GET, { url: calendarIcalFeed(filters) });

describe("GET /calendar.ics", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("responds 204 when there is nothing to list", async () => {
		const response = await fetchFeed();

		expect(response.status).toBe(204);
	});

	test("lists the events of the next two weeks", async () => {
		await CalendarEventFactory.create({
			authorId: authorId(),
			name: "Ink Clash Open",
			startTimes: [databaseTimestampNow() + DAY],
		});
		await CalendarEventFactory.create({
			authorId: authorId(),
			name: "Far Future Cup",
			startTimes: [databaseTimestampNow() + (FEED_DAYS + 2) * DAY],
		});

		const response = await fetchFeed();

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/calendar; charset=utf-8",
		);
		const feed = await response.text();
		expect(feed).toContain("BEGIN:VCALENDAR");
		expect(feed).toContain("SUMMARY:Ink Clash Open");
		expect(feed).not.toContain("Far Future Cup");
	});

	test("links a tournament's page that is right whatever its status", async () => {
		const { id } = await TournamentFactory.create({
			authorId: authorId(),
			startTimes: [databaseTimestampNow() + DAY],
		});

		const feed = await (await fetchFeed()).text();

		expect(feed).toMatch(new RegExp(`^URL:https?://.+/to/${id}\\r?$`, "m"));
	});

	test("leaves out the events the feed's filters hide", async () => {
		await CalendarEventFactory.create({
			authorId: authorId(),
			name: "Hosted Elsewhere",
			startTimes: [databaseTimestampNow() + DAY],
		});
		await TournamentFactory.create({
			authorId: authorId(),
			name: "Hosted Here",
			startTimes: [databaseTimestampNow() + DAY],
		});

		const response = await fetchFeed({
			...CalendarEvent.defaultFilters(),
			isSendou: true,
		});

		const feed = await response.text();
		expect(feed).toContain("SUMMARY:Hosted Here");
		expect(feed).not.toContain("Hosted Elsewhere");
	});
});

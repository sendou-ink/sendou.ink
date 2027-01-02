import { addDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as TeamEventFactory from "~/db/seed/factories/TeamEventFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	databaseTimestampToInstant,
	dateToDatabaseTimestamp,
	daysAgo,
} from "~/utils/dates";
import {
	assertResponseErrored,
	callMutationAnswer,
	readQuery,
	type TestUser,
} from "~/utils/Test";
import * as AvailabilityRepository from "../AvailabilityRepository.server";
import * as mutations from "./schedule-mutations";
import * as queries from "./schedule-queries";

const users = UserFactory.pool();
const ownerId = () => users.id(1);
const memberId = () => users.id(2);
const outsiderId = () => users.id(3);

const as = (user: TestUser, call: () => Promise<unknown>) =>
	callMutationAnswer(call, { user }) as Promise<Response>;

describe("team schedule", () => {
	let customUrl: string;
	let teamId: number;

	const tomorrow = () => addDays(new Date(), 1);

	const newEvent = (participantUserIds: string[] = []) => ({
		customUrl,
		name: "Practice",
		startsAt: databaseTimestampToInstant(dateToDatabaseTimestamp(tomorrow())),
		duration: "60" as const,
		participants:
			participantUserIds.length > 0 ? ("SELECTED" as const) : ("ALL" as const),
		participantUserIds,
	});

	const eventsOfTeam = (id = teamId) =>
		AvailabilityRepository.findTeamEventsByTeamId({
			teamId: id,
			startsAt: Temporal.Instant.fromEpochMilliseconds(0),
			endsAt: daysAgo(-30),
		});

	beforeEach(async () => {
		await users.create(3);

		const team = await TeamFactory.create({
			memberUserIds: [ownerId(), memberId()],
		});
		customUrl = team.customUrl;
		teamId = team.id;
	});

	test("teamSchedule shows no weeks to one outside the team", async () => {
		const data = await readQuery(() => queries.teamSchedule(customUrl), {
			user: outsiderId(),
		});

		expect(data.weeks).toBeNull();
	});

	test("teamSchedule shows a member the current and the next week", async () => {
		const data = await readQuery(() => queries.teamSchedule(customUrl), {
			user: memberId(),
		});

		expect(data.weeks).toHaveLength(2);
	});

	test("the owner adds an event", async () => {
		await as(ownerId(), () => mutations.addTeamEvent(newEvent()));

		expect(await eventsOfTeam()).toHaveLength(1);
	});

	test("rejects adding an event by a member who can't edit the team", async () => {
		const response = await as(memberId(), () =>
			mutations.addTeamEvent(newEvent()),
		);

		expect(response.status).toBe(403);
		expect(await eventsOfTeam()).toHaveLength(0);
	});

	test("rejects participants outside the team", async () => {
		const response = await as(ownerId(), () =>
			mutations.addTeamEvent(newEvent([String(outsiderId())])),
		);

		assertResponseErrored(response, "Participants must be members");
		expect(await eventsOfTeam()).toHaveLength(0);
	});

	test("rejects deleting another team's event", async () => {
		const otherTeam = await TeamFactory.create({
			memberUserIds: [outsiderId()],
		});
		const { id: eventId } = await TeamEventFactory.create({
			authorId: outsiderId(),
			teamId: otherTeam.id,
			startsAt: tomorrow().toTemporalInstant(),
			endsAt: tomorrow().toTemporalInstant().add({ hours: 1 }),
		});

		const response = await as(ownerId(), () =>
			mutations.deleteTeamEvent({ customUrl, eventId }),
		);

		assertResponseErrored(response, "Event does not belong to the team");
		expect(await eventsOfTeam(otherTeam.id)).toHaveLength(1);
	});
});

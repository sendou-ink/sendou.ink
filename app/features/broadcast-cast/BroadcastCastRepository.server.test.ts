import { beforeEach, describe, expect, test } from "vitest";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as CalendarEventResultFactory from "~/db/seed/factories/CalendarEventResultFactory";
import * as ResultHighlightFactory from "~/db/seed/factories/ResultHighlightFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as BroadcastCastRepository from "./BroadcastCastRepository.server";

const users = UserFactory.pool();
const playerId = () => users.id(1);
const opponentId = () => users.id(2);

const SERIES_START = new Date(Date.UTC(2026, 5, 1));

beforeEach(async () => {
	await users.create(2);
});

describe("BroadcastCastRepository.findAllSeriesResultsByUserIds", () => {
	test("gives the results of the organization's events of the series, hosted and reported, the current tournament left out", async () => {
		const { id: organizationId } = await TournamentOrganizationFactory.create({
			ownerId: playerId(),
		});
		const { id: otherOrganizationId } =
			await TournamentOrganizationFactory.create({ ownerId: playerId() });
		const hosted = await playedTournament({
			name: "Zone Cup 1",
			organizationId,
		});
		await reportedEvent({ name: "Zone Cup 2", organizationId, placement: 3 });
		await reportedEvent({ name: "Other Cup", organizationId, placement: 1 });
		await reportedEvent({
			name: "Zone Cup 3",
			organizationId: otherOrganizationId,
			placement: 1,
		});
		const current = await playedTournament({
			name: "Zone Cup 4",
			organizationId,
		});

		const results = await BroadcastCastRepository.findAllSeriesResultsByUserIds(
			{
				userIds: [playerId()],
				organizationId,
				eventNameFilter: { include: ["zone cup"], exclude: [] },
				excludeTournamentId: current.id,
			},
		);

		expect(
			results
				.map((result) => result.eventName)
				.sort((a, b) => a.localeCompare(b)),
		).toEqual(["Zone Cup 1", "Zone Cup 2"]);
		expect(
			results.find((result) => result.eventName === "Zone Cup 1"),
		).toMatchObject({
			userId: playerId(),
			teamKey: `hosted-${hosted.teams[0].id}`,
			startTime: SERIES_START.getTime(),
		});
		expect(
			results.find((result) => result.eventName === "Zone Cup 2"),
		).toMatchObject({ userId: playerId(), placement: 3, participantCount: 8 });
	});
});

describe("BroadcastCastRepository.findAllHighlightedResultsByUserIds", () => {
	test("gives only the results the user highlighted, hosted and reported", async () => {
		const highlightedTournament = await playedTournament({
			name: "Highlighted Invitational",
			organizationId: null,
			tier: 2,
		});
		await playedTournament({ name: "Forgotten Cup", organizationId: null });
		const highlightedEvent = await reportedEvent({
			name: "Highlighted Open",
			organizationId: null,
			placement: 2,
		});
		await reportedEvent({
			name: "Forgotten Open",
			organizationId: null,
			placement: 2,
		});
		await ResultHighlightFactory.replaceAll({
			userId: playerId(),
			resultTeamIds: [highlightedEvent.teams[0].id],
			resultTournamentTeamIds: [highlightedTournament.teams[0].id],
		});

		const results =
			await BroadcastCastRepository.findAllHighlightedResultsByUserIds({
				userIds: [playerId(), opponentId()],
				excludeTournamentId: 0,
			});

		expect(
			results
				.map((result) => result.eventName)
				.sort((a, b) => a.localeCompare(b)),
		).toEqual(["Highlighted Invitational", "Highlighted Open"]);
		expect(
			results.map((result) => [result.eventName, result.tier]),
		).toContainEqual(["Highlighted Invitational", 2]);
		expect(
			results.map((result) => [result.eventName, result.tier]),
		).toContainEqual(["Highlighted Open", null]);
	});
});

function playedTournament({
	name,
	organizationId,
	tier,
}: {
	name: string;
	organizationId: number | null;
	tier?: 2;
}) {
	return TournamentFactory.createPlayed(
		{
			name,
			organizationId,
			authorId: playerId(),
			startTimes: [dateToDatabaseTimestamp(SERIES_START)],
			minMembersPerTeam: 1,
		},
		{ teamRosters: [[playerId()], [opponentId()]], playedOut: "all", tier },
	);
}

function reportedEvent({
	name,
	organizationId,
	placement,
}: {
	name: string;
	organizationId: number | null;
	placement: number;
}) {
	return CalendarEventFactory.create({
		name,
		organizationId,
		authorId: playerId(),
		startTimes: [dateToDatabaseTimestamp(SERIES_START)],
	}).then(({ id: eventId }) =>
		CalendarEventResultFactory.create({
			eventId,
			participantCount: 8,
			results: [
				{
					teamName: "Team Player",
					placement,
					players: [{ userId: playerId(), name: null }],
				},
			],
		}),
	);
}

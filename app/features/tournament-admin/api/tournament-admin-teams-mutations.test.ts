import * as R from "remeda";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as frontPageQueries from "~/features/front-page/api/front-page-queries";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentLFGChannel } from "~/features/tournament-lfg/tournament-lfg-utils";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import { invariant } from "~/utils/invariant";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import * as mutations from "./tournament-admin-mutations";

vi.mock("~/features/chat/ChatSystemMessage.server", () => ({
	send: vi.fn(),
	notifyStatusChanged: vi.fn(),
	notifyNotificationsChanged: vi.fn(),
	notifyRoomsChanged: vi.fn(),
	notifyRoomsChangedByRoomIds: vi.fn(),
}));

const TEAM_COUNT = 4;

const users = UserFactory.pool();
const organizerId = () => users.id(TEAM_COUNT + 1);
const otherOrganizerId = () => users.id(TEAM_COUNT + 2);

describe("deleteTeam", () => {
	test("refreshes the calendar and the front page, which list the tournament's team count", async () => {
		await users.create(TEAM_COUNT + 1);
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1)],
		});

		const response = await callMutationAnswer(
			() =>
				mutations.deleteTeam({ tournamentId: tournament.id, teamId: team.id }),
			{ user: organizerId() },
		);

		expect(
			(response as Response).headers.get("X-Revalidate")?.split(","),
		).toEqual(expect.arrayContaining(frontPageQueries.TEAM_COUNT_KEYS));
	});
});

describe("undoDropTeamOut", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT + 2);
	});

	test("organizer of one tournament cannot undo the drop out of a team of another tournament", async () => {
		const own = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		const other = await TournamentFactory.create({
			authorId: otherOrganizerId(),
			minMembersPerTeam: 1,
		});
		const otherTeamIds: number[] = [];
		for (const userId of users.ids(TEAM_COUNT)) {
			const team = await TournamentTeamFactory.create(
				{ tournamentId: other.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
			otherTeamIds.push(team.id);
		}
		await TournamentFactory.startBracket(other.id);
		const droppedTeamId = otherTeamIds[0];
		await callMutationAnswer(
			() =>
				mutations.dropTeamOut({
					tournamentId: other.id,
					teamId: droppedTeamId,
				}),
			{ user: otherOrganizerId() },
		);
		expect(
			(await tournamentFromDB(other.id)).teamById(droppedTeamId)?.droppedOut,
		).toBeTruthy();

		const response = await callMutationAnswer(
			() =>
				mutations.undoDropTeamOut({
					tournamentId: own.id,
					teamId: droppedTeamId,
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(response as Response, "Invalid team id");
		expect(
			(await tournamentFromDB(other.id)).teamById(droppedTeamId)?.droppedOut,
		).toBeTruthy();
	});

	test("the team is back in the follow-up bracket it had checked in to", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
			bracketProgression: [
				{
					type: "round_robin",
					name: "Groups",
					requiresCheckIn: false,
					settings: {},
				},
				{
					type: "single_elimination",
					name: "Finals",
					requiresCheckIn: true,
					settings: {},
					sources: [{ bracketIdx: 0, placements: [1, 2, 3, 4] }],
				},
			],
		});
		const teamIds: number[] = [];
		for (const userId of users.ids(TEAM_COUNT)) {
			const team = await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [userId] },
				{ isCheckedIn: true, checkedInToBracketIdxs: [1] },
			);
			teamIds.push(team.id);
		}
		await TournamentFactory.playOut(tournament.id, 0);
		const droppedTeamId = teamIds[0];
		const finalsTeamIds = async () =>
			(await tournamentFromDB(tournament.id)).bracketByIdx(1)
				?.participantTournamentTeamIds;

		await callMutationAnswer(
			() =>
				mutations.dropTeamOut({
					tournamentId: tournament.id,
					teamId: droppedTeamId,
				}),
			{ user: organizerId() },
		);
		expect(await finalsTeamIds()).not.toContain(droppedTeamId);

		await callMutationAnswer(
			() =>
				mutations.undoDropTeamOut({
					tournamentId: tournament.id,
					teamId: droppedTeamId,
				}),
			{ user: organizerId() },
		);
		expect(await finalsTeamIds()).toContain(droppedTeamId);
	});
});

describe("checkIn and checkOut", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT + 2);
		vi.mocked(ChatSystemMessage.send).mockClear();
	});

	test.each(["CHECK_IN", "CHECK_OUT"] as const)(
		"%s refreshes the tournament's live viewers and the team's register page",
		async (_action) => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
				minMembersPerTeam: 1,
			});
			const team = await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [users.id(1)] },
				{ isCheckedIn: _action === "CHECK_OUT" },
			);

			const mutation =
				_action === "CHECK_IN" ? mutations.checkIn : mutations.checkOut;
			await callMutationAnswer(
				() =>
					mutation({
						tournamentId: tournament.id,
						teamId: team.id,
						bracketIdx: 0,
					}),
				{ user: organizerId() },
			);

			expect(ChatSystemMessage.send).toHaveBeenCalledWith({
				channel: tournamentChannel(tournament.id),
			});
			expect(ChatSystemMessage.send).toHaveBeenCalledWith({
				channel: tournamentTeamChannel({
					tournamentId: tournament.id,
					teamId: team.id,
				}),
			});
		},
	);
});

describe("deleteTeam", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT + 2);
		vi.mocked(ChatSystemMessage.send).mockClear();
	});

	test("refreshes the tournament's bracket and LFG pages", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1)],
		});

		await callMutationAnswer(
			() =>
				mutations.deleteTeam({ tournamentId: tournament.id, teamId: team.id }),
			{ user: organizerId() },
		);

		expect(ChatSystemMessage.send).toHaveBeenCalledWith({
			channel: tournamentChannel(tournament.id),
		});
		expect(ChatSystemMessage.send).toHaveBeenCalledWith({
			channel: tournamentLFGChannel(tournament.id),
		});
	});
});

describe("dropTeamOut", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("puts the next playable match on the station the ended match freed", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
		} = await createStartedLanTournament({
			authorId: users.id(17),
			teamRosters: R.chunk(users.ids(16), 4),
			stationNames: ["Main stage"],
		});
		await TournamentMatchStationFactory.create({ matchId: first, stationId });
		const droppedTeamId = (
			await tournamentFromDB(tournamentId)
		).brackets[0].data.match.find((match) => match.id === first)?.opponent2?.id;
		if (!droppedTeamId) throw new Error("Semifinal has no team");

		await callMutationAnswer(
			() =>
				mutations.dropTeamOut({
					tournamentId,
					teamId: droppedTeamId,
				}),
			{ user: users.id(17) },
		);

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 0 },
			{ matchId: second, stationId, isAutoAssigned: 1 },
		]);
	});
});

describe("addFakeTeams", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT + 2);
		await UserFactory.createFakePlayerPool();
	});

	const addFakeTeams = (tournamentId: number, count: number) =>
		callMutationAnswer(() => mutations.addFakeTeams({ tournamentId, count }), {
			user: organizerId(),
		});

	test("adds checked in teams of the format's size with a valid map pool", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			isTest: true,
			minMembersPerTeam: 2,
			mapPickingStyle: "AUTO",
		});

		await addFakeTeams(tournament.id, 3);

		const after = await tournamentFromDB(tournament.id);
		const teamPick = after.teamPickSettings;
		invariant(teamPick, "Expected teams to pick maps");
		const mapPools = await TournamentTeamRepository.findMapPoolsByTeamIds(
			after.ctx.teams.map((team) => team.id),
		);
		expect(after.ctx.teams).toHaveLength(3);
		for (const team of after.ctx.teams) {
			expect(team.memberUserIds).toHaveLength(2);
			expect(team.checkIns).toHaveLength(1);
			expect(
				TeamPick.validateTeamPool({
					mapPool: new MapPool(mapPools.get(team.id) ?? []),
					teamPick,
					pool: after.mapPool,
				}),
			).toBe("VALID");
		}
	});

	test("rejects a tournament that is not a test tournament", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		const response = await addFakeTeams(tournament.id, 1);

		assertResponseErrored(
			response as Response,
			"Fake teams can only be added to test tournaments",
		);
		expect((await tournamentFromDB(tournament.id)).ctx.teams).toHaveLength(0);
	});

	test("rejects a test tournament that has started", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			isTest: true,
			minMembersPerTeam: 1,
		});
		for (const userId of users.ids(2)) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
		}
		await TournamentFactory.startBracket(tournament.id);

		const response = await addFakeTeams(tournament.id, 1);

		assertResponseErrored(response as Response, "Tournament has started");
		expect((await tournamentFromDB(tournament.id)).ctx.teams).toHaveLength(2);
	});

	test("counts real teams too towards the 256 team cap", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			isTest: true,
			minMembersPerTeam: 1,
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1)],
		});
		await TournamentTeamFactory.createFakeTeams({
			tournamentId: tournament.id,
			count: 254,
		});

		const overCap = await addFakeTeams(tournament.id, 2);
		assertResponseErrored(overCap as Response, "at most 256 teams");

		await addFakeTeams(tournament.id, 1);
		expect((await tournamentFromDB(tournament.id)).ctx.teams).toHaveLength(256);
	});
});

describe("deleteFakeTeams", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT + 2);
		await UserFactory.createFakePlayerPool();
	});

	test("deletes the fake teams of a test tournament", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			isTest: true,
			minMembersPerTeam: 1,
		});
		const realTeam = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1)],
		});
		await TournamentTeamFactory.createFakeTeams({
			tournamentId: tournament.id,
			count: 3,
		});

		await callMutationAnswer(() => mutations.deleteFakeTeams(tournament.id), {
			user: organizerId(),
		});

		expect(
			(await tournamentFromDB(tournament.id)).ctx.teams.map((team) => team.id),
		).toEqual([realTeam.id]);
	});

	test("rejects a tournament that is not a test tournament", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		const response = await callMutationAnswer(
			() => mutations.deleteFakeTeams(tournament.id),
			{ user: organizerId() },
		);

		assertResponseErrored(
			response as Response,
			"Fake teams can only be deleted from test tournaments",
		);
	});
});

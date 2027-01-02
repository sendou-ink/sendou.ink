import { addHours, subHours, subMinutes } from "date-fns";
import * as R from "remeda";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { instantToSeconds } from "~/db/database-time";
import { backdate } from "~/db/seed/core/backdate";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as SQReadyCheckFactory from "~/db/seed/factories/SQReadyCheckFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentLFGTeamFactory from "~/db/seed/factories/TournamentLFGTeamFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as LobbyProgression from "~/features/lobbies/core/LobbyProgression.server";
import * as LobbyMatchRepository from "~/features/lobbies/LobbyMatchRepository.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import * as PendingCheckIns from "~/features/tournament/core/PendingCheckIns.server";
import { RunningTournaments } from "~/features/tournament-bracket/core/RunningTournaments.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import {
	runningTournamentWithMatch,
	testTournament,
	tournamentCtxTeam,
} from "~/features/tournament-bracket/core/tests/test-utils";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import {
	lobbyPage,
	SENDOUQ_LOOKING_PAGE,
	SENDOUQ_PREPARING_PAGE,
	SENDOUQ_READY_PAGE,
	sendouQMatchPage,
	tournamentRegisterPage,
} from "~/utils/urls";
import { resolveGlobalStatus } from "./global-status.server";

const { mockSeasonCurrentOrPrevious } = vi.hoisted(() => ({
	mockSeasonCurrentOrPrevious: vi.fn(() => ({
		nth: 1,
		starts: new Date("2023-01-01"),
		ends: new Date("2030-12-31"),
	})),
}));

vi.mock("~/features/mmr/core/Seasons", () => ({
	currentOrPrevious: mockSeasonCurrentOrPrevious,
}));

/** Users are interchangeable here, so tests name them by 1-based position. */
const users = UserFactory.pool();

const userIds = (positions: number[]) =>
	positions.map((position) => users.id(position));

const runningTournamentWithOpenCheckIn = ({
	tournamentId,
	teamUserIds,
}: {
	tournamentId: number;
	teamUserIds: number[];
}) =>
	testTournament({
		ctx: {
			id: tournamentId,
			startsAt: new Date(Date.now() + 30 * 60 * 1000).toTemporalInstant(),
			teams: [
				tournamentCtxTeam(1, { memberUserIds: teamUserIds, checkIns: [] }),
			],
		},
	});

describe("resolveGlobalStatus", () => {
	beforeEach(async () => {
		await users.create(9);
		RunningTournaments.clear();
		PendingCheckIns.clearCache();
		await refreshSendouQInstance();
	});

	/** A tournament inside its check-in window, with the users' team registered. */
	const tournamentWithCheckInOpen = async ({
		isCheckedIn,
	}: {
		isCheckedIn?: boolean;
	} = {}) => {
		const startsAt = Temporal.Now.instant().add({ minutes: 30 });
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: users.id(8),
			name: "Pending Cup",
			startTimes: [startsAt],
		});
		await TournamentTeamFactory.create(
			{ tournamentId, memberUserIds: userIds([1, 2, 3, 4]) },
			{ isCheckedIn },
		);

		return { tournamentId, startsAt };
	};

	test("returns null for a user with nothing ongoing", async () => {
		expect(await resolveGlobalStatus(users.id(1))).toBeNull();
	});

	test("resolves a preparing group", async () => {
		await SQGroupFactory.create({
			status: "PREPARING",
			memberUserIds: userIds([1, 2]),
		});
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(1))).toEqual({
			state: "SQ_PREPARING",
			url: SENDOUQ_PREPARING_PAGE,
			groupSize: { members: 2, max: 4 },
		});
	});

	test("resolves a queued group with its likes received", async () => {
		const likerGroup = await SQGroupFactory.create({
			memberUserIds: userIds([5]),
		});
		const group = await SQGroupFactory.create(
			{ memberUserIds: userIds([1, 2]) },
			{ likedByGroupIds: [likerGroup.id] },
		);
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(1))).toEqual({
			state: "SQ_QUEUED",
			url: SENDOUQ_LOOKING_PAGE,
			groupSize: { members: 2, max: 4 },
			count: 1,
			groupId: group.id,
			expiresAt: expect.any(Number),
		});
	});

	test("does not count a like from a group gone stale in the looking pool", async () => {
		const likerGroup = await SQGroupFactory.create({
			memberUserIds: userIds([5]),
		});
		await SQGroupFactory.create(
			{ memberUserIds: userIds([1, 2]) },
			{ likedByGroupIds: [likerGroup.id] },
		);
		await backdate("Group", likerGroup.id, {
			latestActionAt: subMinutes(new Date(), 45),
		});
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(1))).toMatchObject({
			state: "SQ_QUEUED",
			count: 0,
		});
	});

	test("resolves a group inactive for too long as expired", async () => {
		const group = await SQGroupFactory.create({
			memberUserIds: userIds([1, 2]),
		});
		await backdate("Group", group.id, {
			latestActionAt: subHours(new Date(), 2),
		});
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(1))).toEqual({
			state: "SQ_EXPIRED",
			url: SENDOUQ_LOOKING_PAGE,
		});
	});

	test("resolves a ready check", async () => {
		const alphaGroup = await SQGroupFactory.create({
			memberUserIds: userIds([1, 2, 3, 4]),
		});
		const bravoGroup = await SQGroupFactory.create({
			memberUserIds: userIds([5, 6, 7, 8]),
		});
		await SQReadyCheckFactory.create({
			alphaGroupId: alphaGroup.id,
			bravoGroupId: bravoGroup.id,
			confirmedByUserId: users.id(1),
		});
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(5))).toEqual({
			state: "SQ_READY_CHECK",
			url: SENDOUQ_READY_PAGE,
		});
	});

	test("resolves an ongoing match", async () => {
		const match = await SQMatchFactory.create({
			alphaUserIds: userIds([1, 2, 3, 4]),
			bravoUserIds: userIds([5, 6, 7, 8]),
		});
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(1))).toEqual({
			state: "SQ_MATCH",
			url: sendouQMatchPage(match.id),
			sqMatchId: match.id,
			gameNumber: 1,
		});
	});

	test("resolves the game being played of a match mid-way", async () => {
		const match = await SQMatchFactory.create(
			{
				alphaUserIds: userIds([1, 2, 3, 4]),
				bravoUserIds: userIds([5, 6, 7, 8]),
			},
			{ reportedMapCount: 2 },
		);
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(5))).toMatchObject({
			state: "SQ_MATCH",
			sqMatchId: match.id,
			gameNumber: 3,
		});
	});

	test("resolves a reported match still awaiting the confirmation", async () => {
		const match = await SQMatchFactory.create(
			{
				alphaUserIds: userIds([1, 2, 3, 4]),
				bravoUserIds: userIds([5, 6, 7, 8]),
			},
			{ isReported: true },
		);
		await refreshSendouQInstance();

		expect(await resolveGlobalStatus(users.id(5))).toEqual({
			state: "SQ_MATCH",
			url: sendouQMatchPage(match.id),
			sqMatchId: match.id,
			gameNumber: 4,
		});
	});

	test("resolves a tournament the user has yet to check in to", async () => {
		const { tournamentId, startsAt } = await tournamentWithCheckInOpen();

		expect(await resolveGlobalStatus(users.id(1))).toEqual({
			state: "TO_CHECKIN",
			url: tournamentRegisterPage(tournamentId),
			logoUrl: expect.any(String),
			tournamentName: "Pending Cup",
			checkInClosesAt: instantToSeconds(startsAt) * 1000,
		});
	});

	test("resolves nothing once the team has checked in", async () => {
		await tournamentWithCheckInOpen({ isCheckedIn: true });

		expect(await resolveGlobalStatus(users.id(1))).toBeNull();
	});

	test("resolves nothing for a solo player looking for a team", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: users.id(8),
			startTimes: [Temporal.Now.instant().add({ minutes: 30 })],
		});
		await TournamentLFGTeamFactory.create({
			tournamentId,
			userId: users.id(1),
		});

		expect(await resolveGlobalStatus(users.id(1))).toBeNull();
	});

	test("resolves nothing for a league, which has no check-in", async () => {
		const { id: tournamentId } = await TournamentFactory.create(
			{
				authorId: users.id(8),
				startTimes: [Temporal.Now.instant().add({ minutes: 30 })],
			},
			{ isLeague: true },
		);
		await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: userIds([1, 2, 3, 4]),
		});

		expect(await resolveGlobalStatus(users.id(1))).toBeNull();
	});

	test("resolves nothing while check-in has yet to open", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: users.id(8),
			startTimes: [Temporal.Now.instant().add({ hours: 5 })],
		});
		await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: userIds([1, 2, 3, 4]),
		});

		expect(await resolveGlobalStatus(users.id(1))).toBeNull();
	});

	test("an ongoing tournament match beats a check-in of another tournament", async () => {
		await tournamentWithCheckInOpen();
		RunningTournaments.add(
			runningTournamentWithMatch({
				tournamentId: 100,
				teamOneUserIds: userIds([1]),
				teamTwoUserIds: userIds([2]),
			}),
		);

		expect((await resolveGlobalStatus(users.id(1)))?.state).toBe("TO_MATCH");
	});

	test("SendouQ status beats a tournament status", async () => {
		await SQGroupFactory.create({ memberUserIds: userIds([1]) });
		await refreshSendouQInstance();
		RunningTournaments.add(
			runningTournamentWithMatch({
				tournamentId: 1,
				teamOneUserIds: userIds([1]),
				teamTwoUserIds: userIds([2]),
			}),
		);

		expect((await resolveGlobalStatus(users.id(1)))?.state).toBe("SQ_QUEUED");
	});

	test("resolves an ongoing tournament match with the tournament's logo, name and round", async () => {
		const tournament = runningTournamentWithMatch({
			tournamentId: 1,
			teamOneUserIds: userIds([1]),
			teamTwoUserIds: userIds([2]),
		});
		RunningTournaments.add(tournament);
		const match = tournament.bracketByIdx(0)!.data.match[0];

		const status = await resolveGlobalStatus(users.id(1));

		expect(status?.state).toBe("TO_MATCH");
		expect(status?.url).toMatch(/^\/to\/1\/matches\/\d+$/);
		expect(status?.logoUrl).toBe("/test.avif");
		expect(status?.tournamentName).toBe("test");
		expect(status?.roundName).toBeDefined();
		expect(status?.roundName).toBe(
			tournament.matchContextNamesById(match.id).roundName,
		);
	});

	test("resolves a match held for the stream as waiting for the cast, linking to the match in the bracket", async () => {
		const tournament = runningTournamentWithMatch({
			tournamentId: 1,
			teamOneUserIds: userIds([1]),
			teamTwoUserIds: userIds([2]),
			holdFirstMatchForCast: true,
		});
		RunningTournaments.add(tournament);
		const heldMatch = tournament.bracketByIdx(0)!.data.match[0];

		const status = await resolveGlobalStatus(users.id(1));

		expect(status?.state).toBe("TO_WAITING_FOR_CAST");
		expect(status?.url).toBe(
			tournamentBracketsPage({
				tournamentId: 1,
				bracketIdx: 0,
				groupId: heldMatch.groupId,
			}),
		);
		expect(status?.scrollToMatchId).toBe(heldMatch.id);
		expect(status?.tournamentName).toBe("test");
		expect(status?.roundName).toBe(
			tournament.matchContextNamesById(heldMatch.id).roundName,
		);
	});

	test("resolves a LAN match queued for the stream as an ongoing match", async () => {
		RunningTournaments.add(
			runningTournamentWithMatch({
				tournamentId: 1,
				teamOneUserIds: userIds([1]),
				teamTwoUserIds: userIds([2]),
				holdFirstMatchForCast: true,
				isLan: true,
			}),
		);

		expect((await resolveGlobalStatus(users.id(1)))?.state).toBe("TO_MATCH");
	});

	test("resolves an open regular check-in, closing as the tournament starts", async () => {
		const tournament = runningTournamentWithOpenCheckIn({
			tournamentId: 1,
			teamUserIds: userIds([1]),
		});
		RunningTournaments.add(tournament);

		const status = await resolveGlobalStatus(users.id(1));

		expect(status?.state).toBe("TO_CHECKIN");
		expect(status?.url).toBe(tournamentRegisterPage(1));
		expect(status?.tournamentName).toBe("test");
		expect(status?.checkInClosesAt).toBe(
			tournament.ctx.startsAt.epochMilliseconds,
		);
	});

	test("ignores leagues", async () => {
		RunningTournaments.add(
			runningTournamentWithMatch({
				tournamentId: 1,
				teamOneUserIds: userIds([1]),
				teamTwoUserIds: userIds([2]),
				isLeague: true,
			}),
		);

		expect(await resolveGlobalStatus(users.id(1))).toBeNull();
	});

	test("the most urgent status of many running tournaments wins", async () => {
		RunningTournaments.add(
			runningTournamentWithOpenCheckIn({
				tournamentId: 1,
				teamUserIds: userIds([1]),
			}),
		);
		RunningTournaments.add(
			runningTournamentWithMatch({
				tournamentId: 2,
				teamOneUserIds: userIds([1]),
				teamTwoUserIds: userIds([2]),
			}),
		);

		expect((await resolveGlobalStatus(users.id(1)))?.state).toBe("TO_MATCH");
	});

	/** A started lobby of users 1-8 playing its first set, user 9 on the waitlist. */
	const lobbyPlayingSet = async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: users.id(1),
				startsAt: Temporal.Now.instant().subtract({ minutes: 1 }),
			},
			{
				signedUpUserIds: userIds([2, 3, 4, 5, 6, 7, 8]),
				checkedInUserIds: userIds([1, 2, 3, 4, 5, 6, 7, 8]),
				lateWaitlistedUserIds: userIds([9]),
			},
		);
		await LobbyProgression.advance(lobby.id);

		return lobby.id;
	};

	test("playing a lobby's set is being in a lobby match", async () => {
		const lobbyId = await lobbyPlayingSet();

		const status = await resolveGlobalStatus(users.id(1));

		expect(status?.state).toBe("LOBBY_MATCH");
		expect(status?.url).toBe(lobbyPage(lobbyId));
	});

	test("a spot opening in a lobby asks its waitlist to confirm being ready", async () => {
		const lobbyId = await lobbyPlayingSet();
		const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobbyId);

		await LobbyRepository.removeParticipant({
			lobbyId,
			userId: users.id(8),
			unfinishedSetId: set.id,
		});
		await LobbyProgression.advance(lobbyId);

		expect((await resolveGlobalStatus(users.id(9)))?.state).toBe(
			"LOBBY_READY_CHECK",
		);
		expect((await resolveGlobalStatus(users.id(1)))?.state).toBe(
			"LOBBY_IN_ROOM",
		);
	});
});

const lanUsers = UserFactory.pool();

describe("resolveGlobalStatus in a LAN tournament", () => {
	beforeEach(async () => {
		await lanUsers.create(17);
		RunningTournaments.clear();
		PendingCheckIns.clearCache();
		await refreshSendouQInstance();
	});

	/**
	 * The semifinals of a started LAN, the first on its lone station, with a player of each. The second is on no
	 * station unless held in Waiting by hand or queued after the first.
	 */
	const lanWithFirstSemifinalOnStation = async ({
		holdSecondInWaiting = false,
		queueSecondOnStation = false,
	} = {}) => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds,
		} = await createStartedLanTournament({
			authorId: lanUsers.id(1),
			teamRosters: R.chunk(lanUsers.ids().slice(1), 4),
			stationNames: ["Station 1"],
			autoAssign: false,
		});
		await TournamentMatchStationFactory.create({
			matchId: semifinalIds[0],
			stationId,
		});
		if (holdSecondInWaiting || queueSecondOnStation) {
			await TournamentMatchStationFactory.create({
				matchId: semifinalIds[1],
				stationId: queueSecondOnStation ? stationId : null,
			});
		}

		const tournament = await tournamentFromDB(tournamentId);
		RunningTournaments.add(tournament);

		const playerOf = (matchId: number) => {
			const match = tournament.brackets[0].data.match.find(
				(candidate) => candidate.id === matchId,
			)!;
			return tournament.teamById(match.opponent1!.id!)!.memberUserIds[0];
		};

		return {
			firstPlayer: playerOf(semifinalIds[0]),
			secondPlayer: playerOf(semifinalIds[1]),
		};
	};

	test("shows the station the match is queued on, without an ETA when first in its queue", async () => {
		const { firstPlayer } = await lanWithFirstSemifinalOnStation();

		const status = await resolveGlobalStatus(firstPlayer);

		expect(status?.state).toBe("TO_MATCH");
		expect(status?.station).toEqual({
			name: "Station 1",
			locationNote: null,
		});
		// first in the station's queue, no countdown to it
		expect(status?.eta).toBeUndefined();
	});

	test("resolves a playable match on no station as waiting for one, with its ETA", async () => {
		const { secondPlayer } = await lanWithFirstSemifinalOnStation();

		const status = await resolveGlobalStatus(secondPlayer);

		expect(status?.state).toBe("TO_WAITING_FOR_STATION");
		expect(status?.station).toBeUndefined();
		// the lone station plays the other semifinal first
		expect(status?.eta?.earliest).toBeGreaterThan(Date.now());
	});

	test("resolves a match held in Waiting by hand as waiting for a station", async () => {
		const { secondPlayer } = await lanWithFirstSemifinalOnStation({
			holdSecondInWaiting: true,
		});

		const status = await resolveGlobalStatus(secondPlayer);

		expect(status?.state).toBe("TO_WAITING_FOR_STATION");
		expect(status?.station).toBeUndefined();
	});

	test("resolves a match queued behind another on its station as an ongoing one, with its station and ETA", async () => {
		const { secondPlayer } = await lanWithFirstSemifinalOnStation({
			queueSecondOnStation: true,
		});

		const status = await resolveGlobalStatus(secondPlayer);

		expect(status?.state).toBe("TO_MATCH");
		expect(status?.station).toEqual({ name: "Station 1", locationNote: null });
		expect(status?.eta?.earliest).toBeGreaterThan(Date.now());
	});

	test("resolves a playable match as an ongoing one when the LAN has no stations", async () => {
		const { tournamentId, semifinalIds } = await createStartedLanTournament({
			authorId: lanUsers.id(1),
			teamRosters: R.chunk(lanUsers.ids().slice(1), 4),
			stationNames: [],
		});
		const tournament = await tournamentFromDB(tournamentId);
		RunningTournaments.add(tournament);
		const match = tournament.brackets[0].data.match.find(
			(candidate) => candidate.id === semifinalIds[0],
		)!;

		const status = await resolveGlobalStatus(
			tournament.teamById(match.opponent1!.id!)!.memberUserIds[0],
		);

		expect(status?.state).toBe("TO_MATCH");
		expect(status?.station).toBeUndefined();
	});
});

const followUpUsers = UserFactory.pool();

describe("resolveGlobalStatus waiting for a follow-up bracket", () => {
	beforeEach(async () => {
		await followUpUsers.create(17);
		RunningTournaments.clear();
		PendingCheckIns.clearCache();
		await refreshSendouQInstance();
	});

	/** Round robin group of four teams played out, their top two through to a top cut yet to start. */
	const groupsPlayedOutWaitingForTopCut = async ({
		topCutStartsAt,
	}: {
		topCutStartsAt?: Date;
	}) => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: followUpUsers.id(1),
			name: "Groups Cup",
			startTimes: [Temporal.Now.instant().subtract({ hours: 1 })],
			bracketProgression: [
				{
					name: "Groups",
					type: "round_robin",
					requiresCheckIn: false,
					settings: { teamsPerGroup: 4 },
				},
				{
					name: "Top cut",
					type: "single_elimination",
					requiresCheckIn: false,
					settings: {},
					sources: [{ bracketIdx: 0, placements: [1, 2] }],
					startTime: topCutStartsAt
						? topCutStartsAt.toTemporalInstant()
						: undefined,
				},
			],
		});
		for (const memberUserIds of R.chunk(followUpUsers.ids().slice(1), 4)) {
			await TournamentTeamFactory.create(
				{ tournamentId, memberUserIds },
				{ isCheckedIn: true },
			);
		}
		await TournamentFactory.playOut(tournamentId, 0);

		const tournament = await tournamentFromDB(tournamentId);
		RunningTournaments.add(tournament);
		const topCutTeamId =
			tournament.bracketByIdx(1)!.participantTournamentTeamIds[0];

		return {
			tournamentId,
			topCutPlayerId: tournament.teamById(topCutTeamId)!.memberUserIds[0],
		};
	};

	test("resolves waiting for a follow-up bracket the organizer starts, linking to it", async () => {
		const { tournamentId, topCutPlayerId } =
			await groupsPlayedOutWaitingForTopCut({});

		const status = await resolveGlobalStatus(topCutPlayerId);

		expect(status).toMatchObject({
			state: "TO_WAITING_FOR_BRACKET",
			url: tournamentBracketsPage({ tournamentId, bracketIdx: 1 }),
			tournamentName: "Groups Cup",
			bracketName: "Top cut",
		});
		expect(status?.bracketStartsAt).toBeUndefined();
	});

	test("resolves waiting for a follow-up bracket starting later the same day, with its start time", async () => {
		const topCutStartsAt = addHours(new Date(), 3);
		const { topCutPlayerId } = await groupsPlayedOutWaitingForTopCut({
			topCutStartsAt,
		});

		const status = await resolveGlobalStatus(topCutPlayerId);

		expect(status?.state).toBe("TO_WAITING_FOR_BRACKET");
		expect(status?.bracketStartsAt).toBe(
			databaseTimestampToDate(
				dateToDatabaseTimestamp(topCutStartsAt),
			).getTime(),
		);
	});

	test("resolves nothing while waiting for a follow-up bracket of the next day", async () => {
		const { topCutPlayerId } = await groupsPlayedOutWaitingForTopCut({
			topCutStartsAt: addHours(new Date(), 22),
		});

		expect(await resolveGlobalStatus(topCutPlayerId)).toBeNull();
	});
});

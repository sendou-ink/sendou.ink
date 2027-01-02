import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as NotificationFactory from "~/db/seed/factories/NotificationFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import type { TournamentSettings } from "~/db/tables-json";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as NotificationRepository from "~/features/notifications/NotificationRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import { cache } from "~/utils/cache.server";
import { readQuery } from "~/utils/Test";
import { startMatchOfAdminTeam } from "../tests/fixtures";
import * as queries from "./tournament-match-queries";

const ROSTER_SIZE = 4;

/** The players of the set of {@link startMatchOfAdminTeam}, its organizer created apart from them for their pinned id. */
const players = UserFactory.pool();

let page: Awaited<ReturnType<typeof startMatchOfAdminTeam>>;

const loadMatch = (
	tournamentId: number,
	matchId: number,
	{ user }: { user?: number } = {},
) =>
	readQuery(
		() => queries.tournamentMatchDetails(String(tournamentId), String(matchId)),
		{ user },
	);

const loadPageMatch = () => loadMatch(page.tournamentId, page.matchId);

const createTournamentTeam = (
	forTournamentId: number,
	memberUserIds: number[],
) =>
	TournamentTeamFactory.create(
		{ tournamentId: forTournamentId, memberUserIds },
		{ isCheckedIn: true },
	);

describe("tournamentMatchDetails", () => {
	describe("of a set of two teams", () => {
		beforeEach(async () => {
			page = await startMatchOfAdminTeam(players, 11);
		});

		test("results are an empty array for a new match", async () => {
			const data = await loadPageMatch();

			expect(data.results).toBeDefined();
			expect(data.results.length).toBe(0);
		});

		test("returns TO picked map list for match", async () => {
			const data = await loadPageMatch();

			expect(data.mapList).toBeDefined();
			expect(data.mapList?.length).toBe(3);
			expect(data.mapList?.[0].source).toBe("TO");
			expect(data.mapList?.[0].mode).toBe("SZ");
			expect(data.mapList?.[0].stageId).toBe(1);
		});

		test("friend codes go to the players of the match and not to a user outside of it or a logged out viewer", async () => {
			const forLoggedOut = await loadPageMatch();
			const [player, otherPlayer] = forLoggedOut.match.players;
			const forPlayer = await loadMatch(page.tournamentId, page.matchId, {
				user: player.id,
			});
			const forOutsider = await loadMatch(page.tournamentId, page.matchId, {
				user: players.id(10),
			});

			expect(forLoggedOut.friendCodes).toEqual({});
			expect(forOutsider.friendCodes).toEqual({});
			expect(forPlayer.friendCodes[otherPlayer.id]).toEqual(expect.any(String));
		});

		test("matchIsOver is false for a new match", async () => {
			const data = await loadPageMatch();

			expect(data.matchIsOver).toBe(false);
		});

		// a BYE and a TBD opponent are states the surrounding bracket produces, so written not seeded
		test("404s when accessing a BYE match", async () => {
			// biome-ignore lint/plugin: a state the surrounding bracket produces
			await db
				.updateTable("TournamentMatch")
				.set({ opponentTwo: null })
				.where("id", "=", page.matchId)
				.execute();

			await expect(loadPageMatch()).rejects.toMatchObject({ status: 404 });
		});

		test("doesn't 404 when an opponent is a TBD placeholder waiting for an earlier match", async () => {
			// biome-ignore lint/plugin: a state the surrounding bracket produces
			await db
				.updateTable("TournamentMatch")
				.set({ opponentTwo: { id: null } })
				.where("id", "=", page.matchId)
				.execute();

			await expect(loadPageMatch()).resolves.toBeDefined();
		});

		test.each([
			{ isRealtime: false, hasScheduling: true, phase: "UNSCHEDULED" },
			{ isRealtime: true, hasScheduling: false, phase: "CLOSED" },
		])(
			"a set of a league bracket with isRealtime $isRealtime is $phase",
			async ({ isRealtime, hasScheduling, phase }) => {
				const league = await TournamentFactory.create(
					{ authorId: page.organizerId },
					{ isLeague: true },
				);
				await createTournamentTeam(league.id, players.ids(ROSTER_SIZE));
				await createTournamentTeam(
					league.id,
					players.ids(ROSTER_SIZE * 2).slice(ROSTER_SIZE),
				);
				const [match] = await TournamentFactory.startBracket(league.id, {
					isRealtime,
				});

				const data = await loadMatch(league.id, match.id);

				expect(data.schedule.hasScheduling).toBe(hasScheduling);
				expect(data.schedule.phase).toBe(phase);
			},
		);
	});

	describe("of a round robin set with team picked maps", () => {
		const TEAM_COUNT = 4;

		const ONE_POOL: TournamentSettings["bracketProgression"] = [
			{
				name: "Pool",
				type: "round_robin",
				requiresCheckIn: false,
				settings: { teamsPerGroup: TEAM_COUNT },
			},
		];

		/** Every team picked the same maps, so each match has more shared picks than it has games. */
		const TEAM_PICKS = new MapPool([
			{ mode: "SZ", stageId: 1 },
			{ mode: "SZ", stageId: 2 },
			{ mode: "TC", stageId: 3 },
			{ mode: "TC", stageId: 4 },
			{ mode: "RM", stageId: 5 },
			{ mode: "RM", stageId: 6 },
			{ mode: "CB", stageId: 7 },
			{ mode: "CB", stageId: 8 },
		]);

		const users = UserFactory.pool();

		let tournamentId: number;
		let secondRoundMatch: { id: number; teamIds: [number, number] };

		const loadMapList = async () => {
			const data = await loadMatch(tournamentId, secondRoundMatch.id);

			return data.mapList?.map((map) => `${map.mode} ${map.stageId}`);
		};

		/** A deploy or the shared LRU cache evicting the entry. */
		const loseServerCache = () => cache.clear();

		const recentlyPlayedCount = async (mapList: string[] | undefined) => {
			const recentlyPlayed = (
				await TournamentTeamRepository.findRecentlyPlayedMapsByIds({
					teamIds: secondRoundMatch.teamIds,
					excludeMatchId: secondRoundMatch.id,
				})
			).flatMap((maps) => maps.map((map) => `${map.mode} ${map.stageId}`));

			return (mapList ?? []).filter((map) => recentlyPlayed.includes(map))
				.length;
		};

		beforeEach(async () => {
			await users.create(TEAM_COUNT + 1);
			const [organizer, ...teamUserIds] = users.ids(TEAM_COUNT + 1);

			const tournament = await TournamentFactory.create({
				authorId: organizer,
				bracketProgression: ONE_POOL,
				mapPickingStyle: "AUTO",
				minMembersPerTeam: 1,
			});
			tournamentId = tournament.id;

			for (const userId of teamUserIds) {
				await TournamentTeamFactory.create(
					{ tournamentId, memberUserIds: [userId], mapPool: TEAM_PICKS },
					{ isCheckedIn: true },
				);
			}

			await TournamentFactory.startBracket(tournamentId);

			const bracket = (await tournamentFromDB(tournamentId)).bracketByIdx(0)!;
			const secondRound = bracket.data.round.find(
				(round) => round.number === 2,
			)!;
			const match = bracket.data.match.find(
				(candidate) => candidate.roundId === secondRound.id,
			)!;
			secondRoundMatch = {
				id: match.id,
				teamIds: [match.opponent1!.id!, match.opponent2!.id!],
			};
		});

		test("map list is empty while the teams are still to finish the previous round", async () => {
			expect(await loadMapList()).toEqual([]);
		});

		test("map list opened before the teams' earlier round stays the same when the server cache is lost mid-set", async () => {
			await loadMapList();

			await TournamentFactory.playMatches(tournamentId, { roundNumbers: [1] });
			await TournamentFactory.playMatches(tournamentId, {
				matchIds: [secondRoundMatch.id],
				mapCount: 1,
			});

			const shownAfterGameOne = await loadMapList();
			loseServerCache();
			const shownAfterTheCacheIsLost = await loadMapList();

			expect(shownAfterTheCacheIsLost).toEqual(shownAfterGameOne);
		});

		test("map list opened before the teams' earlier round avoids the maps they played there", async () => {
			await loadMapList();
			await TournamentFactory.playMatches(tournamentId, { roundNumbers: [1] });
			const openedBeforeRoundOne = await loadMapList();

			loseServerCache();
			const openedAfterRoundOne = await loadMapList();

			expect(await recentlyPlayedCount(openedBeforeRoundOne)).toBe(
				await recentlyPlayedCount(openedAfterRoundOne),
			);
		});
	});

	describe("of a LAN set", () => {
		const lanUsers = UserFactory.pool();

		beforeEach(async () => {
			await lanUsers.create(17);
		});

		const createLan = () =>
			createStartedLanTournament({
				authorId: lanUsers.id(1),
				teamRosters: R.chunk(lanUsers.ids().slice(1), 4),
				stationNames: ["Station 1"],
				autoAssign: false,
			});

		test("shows the station the match is queued on and when it's expected to start, unless it's first in the queue", async () => {
			const {
				tournamentId,
				stationIds: [stationId],
				semifinalIds,
			} = await createLan();
			for (const semifinalId of semifinalIds) {
				await TournamentMatchStationFactory.create({
					matchId: semifinalId,
					stationId,
				});
			}

			const first = await loadMatch(tournamentId, semifinalIds[0]);
			const second = await loadMatch(tournamentId, semifinalIds[1]);

			expect(first.station?.shortName).toBe("1");
			expect(second.station?.name).toBe("Station 1");
			// first in the station's queue, no countdown to it
			expect(first.eta).toBeNull();
			// played after the first semifinal on the lone station
			expect(second.eta!.earliest).toBeGreaterThan(
				Temporal.Now.instant().epochMilliseconds,
			);
		});

		test("tells the stream station playing the queue the match is in, and whether it plays the match now", async () => {
			const {
				tournamentId,
				semifinalIds: [first, second],
			} = await createStartedLanTournament({
				authorId: lanUsers.id(1),
				teamRosters: R.chunk(lanUsers.ids().slice(1), 4),
				stationNames: ["Main stage", "Station 2"],
				autoAssign: false,
				streamAccount: "lan_cast",
			});
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: first,
				twitchAccount: "lan_cast",
			});
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: second,
				twitchAccount: "lan_cast",
			});

			expect((await loadMatch(tournamentId, first)).streamStation).toEqual({
				name: "Main stage",
				isPlayingMatch: true,
			});
			expect((await loadMatch(tournamentId, second)).streamStation).toEqual({
				name: "Main stage",
				isPlayingMatch: false,
			});
		});

		test("has no stream station for a match in the queue of a channel without one", async () => {
			const {
				tournamentId,
				semifinalIds: [first],
			} = await createLan();
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: first,
				twitchAccount: "lan_cast",
			});

			expect((await loadMatch(tournamentId, first)).streamStation).toBeNull();
		});

		test("marks the player's station notifications of the match as seen", async () => {
			const {
				tournamentId,
				semifinalIds: [first],
			} = await createLan();
			const playerId = lanUsers.id(2);
			for (const type of [
				"TO_MATCH_STATION_ASSIGNED",
				"TO_MATCH_STATION_MOVED",
			] as const) {
				await NotificationFactory.create({
					notification: {
						type,
						meta: {
							tournamentId,
							matchId: first,
							station: "Station 1",
							matchName: "Semis 1",
							opponentTeamName: "Team Olive",
						},
					},
					users: [{ userId: playerId, seen: 0 }],
				});
			}

			await loadMatch(tournamentId, first, { user: playerId });

			expect(
				(await NotificationRepository.findByUserId(playerId)).map(
					({ seen }) => seen,
				),
			).toEqual([1, 1]);
		});

		test("shows no station for a match on none", async () => {
			const { tournamentId, semifinalIds } = await createLan();

			const data = await loadMatch(tournamentId, semifinalIds[0]);

			expect(data.station).toBeNull();
			expect(data.eta).not.toBeNull();
		});
	});
});

describe("tournamentMatchChatRooms", () => {
	const pickupTeamUserIds = () => players.ids(ROSTER_SIZE);
	const opponentUserIds = () => players.ids(ROSTER_SIZE * 2).slice(ROSTER_SIZE);

	beforeEach(async () => {
		page = await startMatchOfAdminTeam(players, 11);
	});

	/** Team one formed via LFG, so it has a chat room of its own, the opponent too if `opponentIsPickup`. */
	const startMatchWithPickupTeam = async ({
		opponentIsPickup = false,
	} = {}) => {
		const tournament = await TournamentFactory.create({
			authorId: page.organizerId,
		});
		const createTeam = (
			name: string,
			memberUserIds: number[],
			isPickup: boolean,
		) =>
			TournamentTeamFactory.create(
				{
					tournamentId: tournament.id,
					memberUserIds,
					team: { name, prefersNotToHost: 0, teamId: null },
				},
				{ isCheckedIn: true, isLooking: isPickup },
			);
		await createTeam("Pickup One", pickupTeamUserIds(), true);
		await createTeam("Opponent", opponentUserIds(), opponentIsPickup);

		const [match] = await TournamentFactory.startBracket(tournament.id);

		return { tournamentId: tournament.id, matchId: match.id };
	};

	const surfacedRooms = async (
		user: number,
		options?: Parameters<typeof startMatchWithPickupTeam>[0],
	) => {
		const { tournamentId, matchId } = await startMatchWithPickupTeam(options);
		const chatRooms = await readQuery(
			() =>
				queries.tournamentMatchChatRooms(String(tournamentId), String(matchId)),
			{ user },
		);

		return chatRooms.map(({ room, autoOpen, label }) => ({
			type: room.type,
			autoOpen,
			label,
		}));
	};

	test("opens a participant's own pickup team chat after the match chat", async () => {
		expect(
			await surfacedRooms(pickupTeamUserIds()[1], { opponentIsPickup: true }),
		).toEqual([
			{ type: "TOURNAMENT_MATCH", autoOpen: true },
			{ type: "TOURNAMENT_TEAM", autoOpen: true },
		]);
	});

	test("opens a registered team's own chat after the match chat too", async () => {
		expect(await surfacedRooms(opponentUserIds()[0])).toEqual([
			{ type: "TOURNAMENT_MATCH", autoOpen: true },
			{ type: "TOURNAMENT_TEAM", autoOpen: true },
		]);
	});

	test("surfaces both team chats read-only to an organizer outside the match", async () => {
		expect(
			await surfacedRooms(page.organizerId, { opponentIsPickup: true }),
		).toEqual([
			{ type: "TOURNAMENT_MATCH", autoOpen: true },
			{ type: "TOURNAMENT_TEAM", autoOpen: false, label: "Pickup One" },
			{ type: "TOURNAMENT_TEAM", autoOpen: false, label: "Opponent" },
		]);
	});
});

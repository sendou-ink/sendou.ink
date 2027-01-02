import { subMinutes } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as LobbyProgression from "~/features/lobbies/core/LobbyProgression.server";
import type { ScannerMatch } from "~/features/scanner/core/scanner-match";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { databaseTimestampToInstant } from "~/utils/dates";
import * as Matches from "./core/Matches";
import type { IngestableGame } from "./core/Scoreboards";
import * as StoredMatches from "./core/StoredMatches.server";
import { NAMES, scannerMatch, WEAPONS } from "./core/tests/fixtures";
import * as ScannerIngestRepository from "./ScannerIngestRepository.server";

const PLAYED_AT = Date.UTC(2026, 7, 1, 18, 0, 0);
/** enough teams for the bracket winner to play more than one match */
const TOURNAMENT_TEAM_COUNT = 4;

describe("addOrMergeMatches", () => {
	test("inserts a fresh match with hash, hints and playedAt", async () => {
		const user = await UserFactory.create();
		const { match: groupMatch } = await setupSendouqMatch();

		const result = await ScannerIngestRepository.addOrMergeMatches({
			povUserId: user.id,
			submitterUserId: user.id,
			matches: [testMatch()],
			context: { type: "sendouq", groupMatchId: groupMatch.id },
		});

		expect(result.insertedCount).toBe(1);
		expect(result.mergedCount).toBe(0);
		expect(result.effectiveMatches).toHaveLength(1);

		const rows = await fetchIngestedMatches();
		expect(rows).toHaveLength(1);
		expect(rows[0].id).toBe(result.effectiveMatches[0].id);
		expect(rows[0].povUserId).toBe(user.id);
		expect(rows[0].submitterUserId).toBe(user.id);
		expect(rows[0].playedAt).toEqual(
			Temporal.Instant.fromEpochMilliseconds(PLAYED_AT),
		);
		expect(rows[0].matchHash).toMatch(/^[0-9a-f]{64}$/);
		expect(rows[0].groupMatchIdHint).toBe(groupMatch.id);
		expect(rows[0].tournamentIdHint).toBeNull();
		expect(rows[0].data).toEqual(Matches.canonicalMatch(testMatch()));
	});

	test("identical resend is a no-op that backfills missing hints", async () => {
		const user = await UserFactory.create();
		const { match: groupMatch } = await setupSendouqMatch();

		const first = await ScannerIngestRepository.addOrMergeMatches({
			povUserId: user.id,
			submitterUserId: user.id,
			matches: [testMatch()],
			context: null,
		});
		expect((await fetchIngestedMatches())[0].groupMatchIdHint).toBeNull();

		const second = await ScannerIngestRepository.addOrMergeMatches({
			povUserId: user.id,
			submitterUserId: user.id,
			matches: [testMatch()],
			context: { type: "sendouq", groupMatchId: groupMatch.id },
		});

		expect(second.insertedCount).toBe(0);
		expect(second.mergedCount).toBe(0);
		expect(second.effectiveMatches[0].id).toBe(first.effectiveMatches[0].id);

		const rows = await fetchIngestedMatches();
		expect(rows).toHaveLength(1);
		expect(rows[0].groupMatchIdHint).toBe(groupMatch.id);
	});

	test("a fuller re-send of the same game merges into the stored partial", async () => {
		const user = await UserFactory.create();
		const partial = testMatch({
			playedAt: PLAYED_AT + 5 * 60 * 1000,
			mode: null,
			matchScores: null,
			teams: [{ players: [] }, { players: [] }],
			winner: null,
		});

		const first = await ScannerIngestRepository.addOrMergeMatches({
			povUserId: user.id,
			submitterUserId: user.id,
			matches: [partial],
			context: null,
		});
		expect(first.insertedCount).toBe(1);
		const storedHash = (await fetchIngestedMatches())[0].matchHash;

		const second = await ScannerIngestRepository.addOrMergeMatches({
			povUserId: user.id,
			submitterUserId: user.id,
			matches: [testMatch()],
			context: null,
		});

		expect(second.insertedCount).toBe(0);
		expect(second.mergedCount).toBe(1);
		expect(second.effectiveMatches[0].id).toBe(first.effectiveMatches[0].id);
		expect(second.effectiveMatches[0].data.mode).toBe("SZ");

		const rows = await fetchIngestedMatches();
		expect(rows).toHaveLength(1);
		expect(rows[0].data.mode).toBe("SZ");
		expect(rows[0].data.winner).toBe(0);
		expect(rows[0].data.teams[0].players.map((p) => p.name)).toEqual(
			NAMES.slice(0, 4),
		);
		expect(rows[0].playedAt).toEqual(
			Temporal.Instant.fromEpochMilliseconds(partial.playedAt!),
		);
		expect(rows[0].matchHash).not.toBe(storedHash);
	});
});

describe("addLinks", () => {
	test("creates link rows for group match maps", async () => {
		const user = await UserFactory.create();
		const { maps } = await setupSendouqMatch();

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: null,
				submitterUserId: user.id,
				matches: [
					testMatch(),
					testMatch({ playedAt: PLAYED_AT + 60 * 60 * 1000, stage: 1 }),
				],
				context: null,
			});

		const linkedCount = await ScannerIngestRepository.addLinks({
			links: effectiveMatches.map((effective, i) => ({
				ingestedMatchId: effective.id,
				match: effective.data,
				game: sendouqGame(maps[i]),
			})),
			povUserId: null,
		});

		expect(linkedCount).toBe(2);
		const links = await fetchLinks();
		expect(links).toHaveLength(2);
		expect(links.map((link) => link.ingestedMatchId)).toEqual(
			effectiveMatches.map((effective) => effective.id),
		);
		expect(links.map((link) => link.groupMatchMapId)).toEqual(
			maps.slice(0, 2).map((map) => map.id),
		);
		expect(
			links.every((link) => link.tournamentMatchGameResultId === null),
		).toBe(true);
		expect(await fetchReportedWeapons()).toHaveLength(0);
	});

	test("re-sends are no-ops and only newly created links are counted", async () => {
		const user = await UserFactory.create();
		const { maps } = await setupSendouqMatch();

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: null,
				submitterUserId: user.id,
				matches: [
					testMatch(),
					testMatch({ playedAt: PLAYED_AT + 60 * 60 * 1000, stage: 1 }),
				],
				context: null,
			});
		const links = effectiveMatches.map((effective, i) => ({
			ingestedMatchId: effective.id,
			match: effective.data,
			game: sendouqGame(maps[i]),
		}));

		await ScannerIngestRepository.addLinks({
			links: [links[0]],
			povUserId: null,
		});
		const secondCount = await ScannerIngestRepository.addLinks({
			links,
			povUserId: null,
		});

		expect(secondCount).toBe(1);
		expect(await fetchLinks()).toHaveLength(2);
	});

	test("reports the POV player's weapon once, tagged with its scan and dated to the game", async () => {
		const { match: groupMatch, maps, users } = await setupSendouqMatch();
		const povUser = users[0]!;

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: povUser.id,
				submitterUserId: povUser.id,
				matches: [testMatch({ pov: { team: 0, index: 0 } })],
				context: null,
			});
		const links = [
			{
				ingestedMatchId: effectiveMatches[0].id,
				match: effectiveMatches[0].data,
				game: sendouqGame(maps[0], {
					winnerUserIds: users.slice(0, FULL_GROUP_SIZE).map((user) => user.id),
				}),
			},
		];

		await ScannerIngestRepository.addLinks({ links, povUserId: povUser.id });
		await ScannerIngestRepository.addLinks({ links, povUserId: povUser.id });

		const reportedWeapons = await fetchReportedWeapons();
		expect(reportedWeapons).toHaveLength(1);
		expect(reportedWeapons[0].groupMatchId).toBe(groupMatch.id);
		expect(reportedWeapons[0].tournamentMatchId).toBeNull();
		expect(reportedWeapons[0].mapIndex).toBe(maps[0].index);
		expect(reportedWeapons[0].userId).toBe(povUser.id);
		expect(reportedWeapons[0].weaponSplId).toBe(WEAPONS[0]);
		expect(reportedWeapons[0].ingestedMatchId).toBe(effectiveMatches[0].id);
		expect(reportedWeapons[0].createdAt).toEqual(
			databaseTimestampToInstant(PLAYED_AT / 1000),
		);
	});

	test("reports no weapon for a game other than the one the scan stays linked to", async () => {
		const { maps, users } = await setupSendouqMatch();
		const povUser = users[0]!;
		const winnerUserIds = users
			.slice(0, FULL_GROUP_SIZE)
			.map((user) => user.id);

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: povUser.id,
				submitterUserId: povUser.id,
				matches: [testMatch({ pov: { team: 0, index: 0 } })],
				context: null,
			});
		const linkTo = (map: (typeof maps)[number]) => ({
			ingestedMatchId: effectiveMatches[0].id,
			match: effectiveMatches[0].data,
			game: sendouqGame(map, { winnerUserIds }),
		});

		await ScannerIngestRepository.addLinks({
			links: [linkTo(maps[0])],
			povUserId: null,
		});
		await ScannerIngestRepository.addLinks({
			links: [linkTo(maps[1])],
			povUserId: povUser.id,
		});

		expect(await fetchReportedWeapons()).toHaveLength(0);

		await ScannerIngestRepository.addLinks({
			links: [linkTo(maps[0])],
			povUserId: povUser.id,
		});

		const reportedWeapons = await fetchReportedWeapons();
		expect(reportedWeapons).toHaveLength(1);
		expect(reportedWeapons[0].mapIndex).toBe(maps[0].index);
	});

	test("reports no weapon for a sender outside the game's rosters", async () => {
		const outsider = await UserFactory.create();
		const { maps, users } = await setupSendouqMatch();

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: outsider.id,
				submitterUserId: outsider.id,
				matches: [testMatch({ pov: { team: 0, index: 0 } })],
				context: null,
			});

		const linkedCount = await ScannerIngestRepository.addLinks({
			links: [
				{
					ingestedMatchId: effectiveMatches[0].id,
					match: effectiveMatches[0].data,
					game: sendouqGame(maps[0], {
						winnerUserIds: users
							.slice(0, FULL_GROUP_SIZE)
							.map((user) => user.id),
					}),
				},
			],
			povUserId: outsider.id,
		});

		expect(linkedCount).toBe(1);
		expect(await fetchReportedWeapons()).toHaveLength(0);
	});

	test("deleting the ingested match deletes the weapon reported from it", async () => {
		const { maps, users } = await setupSendouqMatch();
		const povUser = users[0]!;

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: povUser.id,
				submitterUserId: povUser.id,
				matches: [testMatch({ pov: { team: 0, index: 0 } })],
				context: null,
			});
		await ScannerIngestRepository.addLinks({
			links: [
				{
					ingestedMatchId: effectiveMatches[0].id,
					match: effectiveMatches[0].data,
					game: sendouqGame(maps[0], {
						winnerUserIds: users
							.slice(0, FULL_GROUP_SIZE)
							.map((user) => user.id),
					}),
				},
			],
			povUserId: povUser.id,
		});
		expect(await fetchReportedWeapons()).toHaveLength(1);

		// biome-ignore lint/plugin: no production path deletes ingested matches yet
		await db
			.deleteFrom("IngestedMatch")
			.where("id", "=", effectiveMatches[0].id)
			.execute();

		expect(await fetchReportedWeapons()).toHaveLength(0);
	});
});

describe("findScoreboardsByGroupMatchId", () => {
	test("derives group-stamped scoreboards for linked reported maps only", async () => {
		const user = await UserFactory.create();
		const { match: groupMatch, maps } = await setupSendouqMatch({
			isConcluded: true,
		});
		const unreportedMap = maps.find((map) => map.winnerGroupId === null)!;

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: user.id,
				submitterUserId: user.id,
				matches: [
					testMatch(),
					testMatch({ playedAt: PLAYED_AT + 60 * 60 * 1000, stage: 1 }),
				],
				context: null,
			});
		await ScannerIngestRepository.addLinks({
			links: [
				{
					ingestedMatchId: effectiveMatches[0].id,
					match: effectiveMatches[0].data,
					game: sendouqGame(maps[0]),
				},
				{
					ingestedMatchId: effectiveMatches[1].id,
					match: effectiveMatches[1].data,
					game: sendouqGame(unreportedMap),
				},
			],
			povUserId: user.id,
		});

		const scoreboards =
			await ScannerIngestRepository.findScoreboardsByGroupMatchId(
				groupMatch.id,
			);

		expect(scoreboards).toHaveLength(1);
		expect(scoreboards[0].mapIndex).toBe(maps[0].index);
		// alpha won every map and the ingested winner team holds NAMES w1-w4,
		// so the winner-first rows come out stamped alpha then bravo
		expect(scoreboards[0].data.scores).toEqual([100, 52]);
		expect(scoreboards[0].data.players.map((p) => p.name)).toEqual(NAMES);
		expect(scoreboards[0].data.players.map((p) => p.tournamentTeamId)).toEqual([
			...Array(4).fill(groupMatch.alphaGroup.id),
			...Array(4).fill(groupMatch.bravoGroup.id),
		]);
	});
});

describe("findScoreboardsByTournamentMatchIds", () => {
	test("returns the given matches' scoreboards tagged with their match id", async () => {
		const users = await UserFactory.createMany(TOURNAMENT_TEAM_COUNT);
		const tournament = await TournamentFactory.createPlayed(
			{ authorId: users[0]!.id, minMembersPerTeam: 1 },
			{
				teamRosters: users.map((user) => [user.id]),
				playedOut: 0,
			},
		);
		const [firstMatchId, secondMatchId, otherMatchId] = tournament.matches
			.map((match) => match.id)
			.sort((a, b) => a - b);
		const games = await ScannerIngestRepository.gamesInTournamentMatches([
			secondMatchId!,
			firstMatchId!,
			otherMatchId!,
		]);
		const firstGameOf = (matchId: number) =>
			games.find(
				(game) =>
					game.target.type === "tournament" &&
					game.target.tournamentMatchId === matchId,
			)!;
		const linkedGames = [
			firstGameOf(secondMatchId!),
			firstGameOf(firstMatchId!),
			firstGameOf(otherMatchId!),
		];

		const { effectiveMatches } =
			await ScannerIngestRepository.addOrMergeMatches({
				povUserId: users[0]!.id,
				submitterUserId: users[0]!.id,
				matches: linkedGames.map((game, i) =>
					testMatch({
						playedAt: PLAYED_AT + i * 60 * 60 * 1000,
						stage: game.stageId,
					}),
				),
				context: null,
			});
		await ScannerIngestRepository.addLinks({
			links: linkedGames.map((game, i) => ({
				ingestedMatchId: effectiveMatches[i]!.id,
				match: effectiveMatches[i]!.data,
				game,
			})),
			povUserId: users[0]!.id,
		});

		const scoreboards =
			await ScannerIngestRepository.findScoreboardsByTournamentMatchIds([
				secondMatchId!,
				firstMatchId!,
			]);

		expect(
			scoreboards.map(({ tournamentMatchId, mapIndex }) => ({
				tournamentMatchId,
				mapIndex,
			})),
		).toEqual([
			{
				tournamentMatchId: firstMatchId,
				mapIndex: firstGameOf(firstMatchId!).mapIndex,
			},
			{
				tournamentMatchId: secondMatchId,
				mapIndex: firstGameOf(secondMatchId!).mapIndex,
			},
		]);
	});

	test("returns an empty array for no match ids", async () => {
		expect(
			await ScannerIngestRepository.findScoreboardsByTournamentMatchIds([]),
		).toEqual([]);
	});
});

describe("gamesInTournamentMatches", () => {
	test("returns the match's own games only, leaving the rest of the tournament out", async () => {
		const users = await UserFactory.createMany(TOURNAMENT_TEAM_COUNT);
		const tournament = await TournamentFactory.createPlayed(
			{ authorId: users[0]!.id, minMembersPerTeam: 1 },
			{
				teamRosters: users.map((user) => [user.id]),
				playedOut: 0,
			},
		);
		// the bracket winner plays every round on the same map list, so its
		// earlier round's games are the ones a live send could wrongly take
		const [firstMatch, ...laterMatches] = tournament.matches;
		const winnerUserId = users.find(
			(user) =>
				tournament.teams.find((team) => team.id === firstMatch!.winnerTeamId)
					?.memberUserIds[0] === user.id,
		)!.id;

		const games = await ScannerIngestRepository.gamesInTournamentMatches([
			firstMatch!.id,
		]);

		expect(games.length).toBeGreaterThan(0);
		expect(
			games.every(
				(game) =>
					game.target.type === "tournament" &&
					game.target.tournamentMatchId === firstMatch!.id,
			),
		).toBe(true);

		// the tournament-wide list is what the walk would otherwise see
		const allGames =
			await ScannerIngestRepository.gamesPlayedByUserInTournament({
				userId: winnerUserId,
				tournamentId: tournament.id,
			});
		expect(allGames.length).toBeGreaterThan(games.length);
		expect(
			allGames.some(
				(game) =>
					game.target.type === "tournament" &&
					laterMatches.some(
						(match) =>
							game.target.type === "tournament" &&
							game.target.tournamentMatchId === match.id,
					),
			),
		).toBe(true);
	});
});

describe("lobbySetIdAt", () => {
	const users = UserFactory.pool();
	const playerId = () => users.id(1);

	beforeEach(async () => {
		await users.create(8);
	});

	test.each([
		{ why: "played after the set started", setStartedMinutesBefore: 30 },
		{
			why: "set started a little after the client clock",
			setStartedMinutesBefore: -4,
		},
	])("finds the set: $why", async ({ setStartedMinutesBefore }) => {
		const lobbyId = await startedLobby(
			subMinutes(PLAYED_AT, setStartedMinutesBefore),
		);
		const [set] = await db
			.selectFrom("LobbySet")
			.select("id")
			.where("lobbyId", "=", lobbyId)
			.execute();

		expect(
			await ScannerIngestRepository.lobbySetIdAt({
				userId: playerId(),
				at: PLAYED_AT,
			}),
		).toBe(set!.id);
	});

	test.each([
		{ why: "set started over two hours before", setStartedMinutesBefore: 121 },
		{ why: "set started well after", setStartedMinutesBefore: -6 },
	])("returns null: $why", async ({ setStartedMinutesBefore }) => {
		await startedLobby(subMinutes(PLAYED_AT, setStartedMinutesBefore));

		expect(
			await ScannerIngestRepository.lobbySetIdAt({
				userId: playerId(),
				at: PLAYED_AT,
			}),
		).toBeNull();
	});

	async function startedLobby(setStartedAt: Date) {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: users.id(1),
				startsAt: Temporal.Now.instant().subtract({ minutes: 1 }),
			},
			{
				signedUpUserIds: users.ids(8).slice(1),
				checkedInUserIds: users.ids(8),
			},
		);
		await LobbyProgression.advance(lobby.id);
		await LobbyFactory.backdateSets(lobby.id, setStartedAt.toTemporalInstant());

		return lobby.id;
	}
});

/** The default roster's match, stamped with the fixed PLAYED_AT this suite asserts on. */
function testMatch(partial: Partial<ScannerMatch> = {}): ScannerMatch {
	return scannerMatch({ playedAt: PLAYED_AT, ...partial });
}

async function setupSendouqMatch(options: { isConcluded?: boolean } = {}) {
	const users = await UserFactory.createMany(FULL_GROUP_SIZE * 2);
	const match = await SQMatchFactory.create(
		{
			alphaUserIds: users.slice(0, FULL_GROUP_SIZE).map((user) => user.id),
			bravoUserIds: users.slice(FULL_GROUP_SIZE).map((user) => user.id),
		},
		options,
	);

	const maps = await db
		.selectFrom("GroupMatchMap")
		.selectAll()
		.where("matchId", "=", match.id)
		.orderBy("index", "asc")
		.execute();

	return { match, maps, users };
}

/** Every stored match, timelines decompressed back into `data`. */
async function fetchIngestedMatches() {
	const rows = await db
		.selectFrom("IngestedMatch")
		.selectAll()
		.orderBy("id", "asc")
		.execute();

	return rows.map((row) => ({ ...row, data: StoredMatches.fromStored(row) }));
}

function fetchLinks() {
	return db
		.selectFrom("IngestedMatchLink")
		.selectAll()
		.orderBy("id", "asc")
		.execute();
}

function fetchReportedWeapons() {
	return db.selectFrom("ReportedWeapon").selectAll().execute();
}

function sendouqGame(
	map: {
		id: number;
		matchId: number;
		index: number;
		mode: IngestableGame["mode"];
		stageId: IngestableGame["stageId"];
	},
	rosters: Partial<Pick<IngestableGame, "winnerUserIds" | "loserUserIds">> = {},
): IngestableGame {
	return {
		target: {
			type: "sendouq",
			groupMatchMapId: map.id,
			groupMatchId: map.matchId,
		},
		mapIndex: map.index,
		mode: map.mode,
		stageId: map.stageId,
		winnerUserIds: [],
		loserUserIds: [],
		inGameNameByUserId: new Map(),
		playedAt: Temporal.Instant.fromEpochMilliseconds(PLAYED_AT),
		linkedPlayerNames: null,
		...rosters,
	};
}

import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as CalendarEventVenueFactory from "~/db/seed/factories/CalendarEventVenueFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentStationFactory from "~/db/seed/factories/TournamentStationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentSettings } from "~/db/tables-json";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import type { RoundData } from "~/features/tournament-bracket/core/engine/types";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { databaseTimestampToInstant } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import { tournamentDivisionsPage } from "~/utils/urls";
import { createTwoDivisionLeague } from "../tests/fixtures";
import { tournamentBracketsPage } from "../tournament-bracket-urls";
import * as mutations from "./tournament-bracket-mutations";

const locationOf = (answer: unknown) =>
	answer instanceof Response ? answer.headers.get("Location") : null;

const TEAM_COUNT = 8;

/** Two pools of four, the top two of each pool advancing to a single group swiss. */
const POOLS_TO_SWISS: TournamentSettings["bracketProgression"] = [
	{
		name: "Pools",
		type: "round_robin",
		requiresCheckIn: false,
		settings: { teamsPerGroup: 4 },
	},
	{
		name: "Swiss",
		type: "swiss",
		requiresCheckIn: false,
		settings: { groupCount: 1, roundCount: 3 },
		sources: [{ bracketIdx: 0, placements: [1, 2] }],
	},
];

const SINGLE_SWISS: TournamentSettings["bracketProgression"] = [
	{
		name: "Swiss",
		type: "swiss",
		requiresCheckIn: false,
		settings: { groupCount: 1, roundCount: 3 },
	},
];

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const otherOrganizerId = () => users.id(TEAM_COUNT + 1);

describe("unadvanceBracket", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT + 1);
	});

	test("deletes a swiss round of a follow-up swiss bracket whose own follow-ups have not started", async () => {
		const tournament = await TournamentFactory.createPlayed(
			{
				authorId: organizerId(),
				bracketProgression: POOLS_TO_SWISS,
				minMembersPerTeam: 1,
			},
			{
				teamRosters: users.ids(TEAM_COUNT).map((userId) => [userId]),
				playedOut: 0,
			},
		);
		await TournamentFactory.startBracket(tournament.id, { bracketIdx: 1 });

		const before = await tournamentFromDB(tournament.id);
		const swiss = before.bracketByIdx(1);
		invariant(swiss && !swiss.preview);
		const group = swiss.data.group[0];
		const firstRound = swiss.data.round.find(
			(round) => round.groupId === group.id && round.number === 1,
		);
		invariant(firstRound);
		expect(
			swiss.data.match.filter((match) => match.roundId === firstRound.id)
				.length,
		).toBeGreaterThan(0);

		const response = await callMutationAnswer(
			() =>
				mutations.unadvanceBracket({
					tournamentId: tournament.id,
					bracketIdx: 1,
					groupId: group.id,
					roundId: firstRound.id,
				}),
			{ user: organizerId() },
		);

		expect(locationOf(response)).toBeNull();

		const after = await tournamentFromDB(tournament.id);
		const swissAfter = after.bracketByIdx(1);
		invariant(swissAfter);
		expect(
			swissAfter.data.match.filter((match) => match.roundId === firstRound.id),
		).toHaveLength(0);
	});

	test("deletes a swiss round of a starting swiss bracket", async () => {
		const tournament = await createStartedSwissTournament(organizerId());
		const { group, firstRound } = await startedSwissFirstRound(tournament.id);

		const response = await callMutationAnswer(
			() =>
				mutations.unadvanceBracket({
					tournamentId: tournament.id,
					bracketIdx: 0,
					groupId: group.id,
					roundId: firstRound.id,
				}),
			{ user: organizerId() },
		);

		expect(locationOf(response)).toBeNull();
	});

	test("organizer of one tournament cannot delete a round of another tournament", async () => {
		const own = await createStartedSwissTournament(organizerId());
		const other = await createStartedSwissTournament(otherOrganizerId());
		const otherRound = await startedSwissFirstRound(other.id);
		const otherMatchCount = otherRound.matchCount;
		expect(otherMatchCount).toBeGreaterThan(0);

		const response = await callMutationAnswer(
			() =>
				mutations.unadvanceBracket({
					tournamentId: own.id,
					bracketIdx: 0,
					groupId: otherRound.group.id,
					roundId: otherRound.firstRound.id,
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(response as Response);

		const otherAfter = await startedSwissFirstRound(other.id);
		expect(otherAfter.matchCount).toBe(otherMatchCount);
	});
});

async function createStartedSwissTournament(authorId: number) {
	const tournament = await TournamentFactory.create({
		authorId,
		bracketProgression: SINGLE_SWISS,
		minMembersPerTeam: 1,
	});
	for (const userId of users.ids(TEAM_COUNT)) {
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [userId] },
			{ isCheckedIn: true },
		);
	}
	await TournamentFactory.startBracket(tournament.id, { bracketIdx: 0 });

	return tournament;
}

async function startedSwissFirstRound(tournamentId: number) {
	const tournament = await tournamentFromDB(tournamentId);
	const swiss = tournament.bracketByIdx(0);
	invariant(swiss && !swiss.preview);
	const group = swiss.data.group[0];
	const firstRound = swiss.data.round.find(
		(round) => round.groupId === group.id && round.number === 1,
	);
	invariant(firstRound);

	return {
		group,
		firstRound,
		matchCount: swiss.data.match.filter(
			(match) => match.roundId === firstRound.id,
		).length,
	};
}

const RANKED_MODE_ORDER: ModeShort[] = ["SZ", "TC", "RM"];
/** Any fixed point in time works. */
const PLAYABLE_AT = databaseTimestampToInstant(1_800_000_000);
/** Turf War is not among the ranked modes a default team picked tournament plays. */
const MODE_ORDER_WITH_UNPLAYED_MODE: ModeShort[] = ["SZ", "TW", "TC"];

describe("startBracket", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT);
	});

	test("rejects a mode order with a mode the tournament does not play", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		const rounds = await previewRounds(tournament.id);

		const response = await callMutationAnswer(
			() =>
				mutations.startBracket({
					tournamentId: tournament.id,
					bracketIdx: 0,
					thirdPlaceMatchLinked: false,
					isRealtime: false,
					maps: rounds.map((round) =>
						teamPickedRoundMaps(round, MODE_ORDER_WITH_UNPLAYED_MODE),
					),
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(
			response as Response,
			"Mode order includes a mode not played in the tournament",
		);

		const after = await tournamentFromDB(tournament.id);
		expect(after.bracketByIdx(0)?.preview).toBe(true);
	});

	test("starts a team picked bracket with the mode order of every round", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		const rounds = await previewRounds(tournament.id);

		const response = await callMutationAnswer(
			() =>
				mutations.startBracket({
					tournamentId: tournament.id,
					bracketIdx: 0,
					thirdPlaceMatchLinked: false,
					isRealtime: false,
					maps: rounds.map((round) =>
						teamPickedRoundMaps(round, RANKED_MODE_ORDER),
					),
				}),
			{ user: organizerId() },
		);

		expect(locationOf(response)).toBeNull();

		const after = await tournamentFromDB(tournament.id);
		const bracket = after.bracketByIdx(0);
		invariant(bracket && !bracket.preview);
		expect(bracket.data.round.length).toBe(rounds.length);
		for (const round of bracket.data.round) {
			expect(round.maps?.modes).toEqual(RANKED_MODE_ORDER);
			expect(round.maps?.list).toBeFalsy();
		}
	});

	test("puts the first matches of a LAN on its stations", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		await CalendarEventVenueFactory.create({ eventId: tournament.eventId });
		const stations = await TournamentStationFactory.createMany(3, (idx) => ({
			tournamentId: tournament.id,
			name: `Station ${idx + 1}`,
		}));
		const rounds = await previewRounds(tournament.id);

		await callMutationAnswer(
			() =>
				mutations.startBracket({
					tournamentId: tournament.id,
					bracketIdx: 0,
					thirdPlaceMatchLinked: false,
					isRealtime: false,
					maps: rounds.map((round) =>
						teamPickedRoundMaps(round, RANKED_MODE_ORDER),
					),
				}),
			{ user: organizerId() },
		);

		const placements =
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournament.id,
			);
		expect(placements.map((row) => row.stationId)).toEqual(
			stations.map((station) => station.id),
		);
	});

	test.each([
		{ isRealtime: false, hasScheduling: true, isPlayableAt: PLAYABLE_AT },
		{ isRealtime: true, hasScheduling: false, isPlayableAt: null },
	])(
		"starts a league bracket with isRealtime $isRealtime",
		async ({ isRealtime, hasScheduling, isPlayableAt }) => {
			const tournament = await createTeamPickedTournament(organizerId(), {
				isLeague: true,
			});
			const rounds = await previewRounds(tournament.id);

			await callMutationAnswer(
				() =>
					mutations.startBracket({
						tournamentId: tournament.id,
						bracketIdx: 0,
						thirdPlaceMatchLinked: false,
						isRealtime,
						maps: rounds.map((round) => ({
							...teamPickedRoundMaps(round, RANKED_MODE_ORDER),
							isPlayableAt: PLAYABLE_AT,
						})),
					}),
				{ user: organizerId() },
			);

			const bracket = (await tournamentFromDB(tournament.id)).bracketByIdx(0);
			invariant(bracket && !bracket.preview);
			expect(bracket.hasScheduling).toBe(hasScheduling);
			for (const round of bracket.data.round) {
				expect(round.isPlayableAt).toEqual(isPlayableAt);
			}
		},
	);
});

describe("stream queue pairs", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT);
	});

	const CAST_ACCOUNT = "pairs_cast";

	test.each([
		{ type: "single_elimination", settings: {} },
		{ type: "double_elimination", settings: {} },
		{ type: "round_robin", settings: { teamsPerGroup: 4 } },
		{ type: "swiss", settings: { groupCount: 1, roundCount: 3 } },
	] as const)(
		"starting a $type bracket creates the matches its preview pairs and holds them",
		async ({ type, settings }) => {
			const tournament = await createTeamPickedTournament(organizerId(), {
				bracketProgression: [
					{ name: "Main", type, requiresCheckIn: false, settings },
				],
			});

			await startWithEveryPairQueued(tournament.id, 0);

			await expectEveryPairResolvedToItsMatch(tournament.id, 0);
		},
	);

	test("starting a follow-up bracket creates the matches its preview pairs", async () => {
		const tournament = await TournamentFactory.createPlayed(
			{
				authorId: organizerId(),
				bracketProgression: POOLS_TO_SWISS,
				minMembersPerTeam: 1,
				mapPickingStyle: "AUTO",
			},
			{
				teamRosters: users.ids(TEAM_COUNT).map((userId) => [userId]),
				playedOut: 0,
			},
		);

		await startWithEveryPairQueued(tournament.id, 1);

		await expectEveryPairResolvedToItsMatch(tournament.id, 1);
	});

	test("advancing a swiss bracket creates the matches its next round's pairs", async () => {
		const tournament = await createStartedSwissTournament(organizerId());
		await TournamentFactory.playMatches(tournament.id);
		const pairs = await queueEveryPair(tournament.id);
		expect(pairs.length).toBeGreaterThan(0);

		const swiss = (await tournamentFromDB(tournament.id)).bracketByIdx(0);
		invariant(swiss && !swiss.preview);
		await callMutationAnswer(
			() =>
				mutations.advanceBracket({
					tournamentId: tournament.id,
					bracketIdx: 0,
					groupId: swiss.data.group[0].id,
				}),
			{ user: organizerId() },
		);

		await expectEveryPairResolvedToItsMatch(tournament.id, 0);
	});

	test("advancing a swiss bracket doesn't link a pair queued for the same teams in another round", async () => {
		const tournament = await createStartedSwissTournament(organizerId());
		await TournamentFactory.playMatches(tournament.id);
		const [nextRoundPair] = StreamQueueBoard.queueablePairs(
			await tournamentFromDB(tournament.id),
		);
		invariant(nextRoundPair, "expected the next round to be listed");
		await TournamentFactory.queuePair({
			tournamentId: tournament.id,
			pair: { ...nextRoundPair.pair, roundNumber: 3 },
			twitchAccount: CAST_ACCOUNT,
		});

		const swiss = (await tournamentFromDB(tournament.id)).bracketByIdx(0);
		invariant(swiss && !swiss.preview);
		await callMutationAnswer(
			() =>
				mutations.advanceBracket({
					tournamentId: tournament.id,
					bracketIdx: 0,
					groupId: swiss.data.group[0].id,
				}),
			{ user: organizerId() },
		);

		const advanced = await tournamentFromDB(tournament.id);
		expect(advanced.ctx.streamQueue).toMatchObject([{ matchId: null }]);
		expect(StreamQueueBoard.build(advanced).channels[0].queue).toMatchObject([
			{ status: "FLAGGED" },
		]);
	});

	test("starting a bracket with a pair queued twice links it once and still starts", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		const [first] = StreamQueueBoard.queueablePairs(
			await tournamentFromDB(tournament.id),
		);
		invariant(first, "expected a preview pair");
		for (let i = 0; i < 2; i++) {
			await TournamentFactory.queuePair({
				tournamentId: tournament.id,
				pair: first.pair,
				twitchAccount: CAST_ACCOUNT,
			});
		}

		await startBracketWithMutation(tournament.id, 0);

		const started = await tournamentFromDB(tournament.id);
		expect(started.bracketByIdx(0)?.preview).toBe(false);
		expect(
			started.ctx.streamQueue.map((entry) => entry.matchId === null),
		).toEqual([false, true]);
	});

	test("a queued swiss match turns back into its pair on unadvance and links to the round created again", async () => {
		const tournament = await createStartedSwissTournament(organizerId());
		await TournamentFactory.playMatches(tournament.id);
		const advance = async () => {
			const swiss = (await tournamentFromDB(tournament.id)).bracketByIdx(0);
			invariant(swiss && !swiss.preview);
			await callMutationAnswer(
				() =>
					mutations.advanceBracket({
						tournamentId: tournament.id,
						bracketIdx: 0,
						groupId: swiss.data.group[0].id,
					}),
				{ user: organizerId() },
			);
		};
		const secondRoundMatches = async () => {
			const swiss = (await tournamentFromDB(tournament.id)).bracketByIdx(0);
			invariant(swiss && !swiss.preview);
			const secondRound = swiss.data.round.find((round) => round.number === 2);
			invariant(secondRound);

			return {
				swiss,
				secondRound,
				matches: swiss.data.match.filter(
					(match) => match.roundId === secondRound.id,
				),
			};
		};

		await advance();
		const [queued] = (await secondRoundMatches()).matches;
		await TournamentFactory.queueMatch({
			tournamentId: tournament.id,
			matchId: queued.id,
			twitchAccount: CAST_ACCOUNT,
		});
		const { swiss, secondRound } = await secondRoundMatches();
		await callMutationAnswer(
			() =>
				mutations.unadvanceBracket({
					tournamentId: tournament.id,
					bracketIdx: 0,
					groupId: swiss.data.group[0].id,
					roundId: secondRound.id,
				}),
			{ user: organizerId() },
		);

		const [unadvanced] = (await tournamentFromDB(tournament.id)).ctx
			.streamQueue;
		expect(unadvanced).toMatchObject({
			matchId: null,
			bracketIdx: 0,
			roundNumber: 2,
			status: "NOT_STARTED",
		});

		await advance();

		const [relinked] = (await tournamentFromDB(tournament.id)).ctx.streamQueue;
		const relinkedMatch = (await secondRoundMatches()).matches.find(
			(match) => match.id === relinked.matchId,
		);
		invariant(relinkedMatch, "expected the entry to link to a round 2 match");
		expect(
			StreamQueue.isSamePair(StreamQueue.pairOf(relinked)!, [
				relinkedMatch.opponent1?.id ?? null,
				relinkedMatch.opponent2?.id ?? null,
			]),
		).toBe(true);
		expect(relinked.isHeld).toBe(true);
	});

	test("never holds a resolved pair in a LAN", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		await CalendarEventVenueFactory.create({ eventId: tournament.eventId });

		await startWithEveryPairQueued(tournament.id, 0);

		const queue = (await tournamentFromDB(tournament.id)).ctx.streamQueue;
		expect(queue.length).toBeGreaterThan(0);
		expect(queue.every((entry) => entry.matchId !== null)).toBe(true);
		expect(queue.every((entry) => !entry.isHeld)).toBe(true);
	});

	test("leaves a pair that doesn't play each other unresolved and flagged", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		const [first, second] = (await tournamentFromDB(tournament.id)).ctx.teams;
		await TournamentFactory.queuePair({
			tournamentId: tournament.id,
			pair: {
				bracketIdx: 0,
				roundNumber: 1,
				teamOneId: first.id,
				teamTwoId: second.id,
			},
			twitchAccount: CAST_ACCOUNT,
		});

		await startBracketWithMutation(tournament.id, 0);

		const started = await tournamentFromDB(tournament.id);
		expect(started.ctx.streamQueue).toMatchObject([{ matchId: null }]);
		expect(StreamQueueBoard.build(started).channels[0].queue).toMatchObject([
			{ status: "FLAGGED" },
		]);
	});

	async function queueEveryPair(tournamentId: number) {
		const { upcoming } = StreamQueueBoard.build(
			await tournamentFromDB(tournamentId),
		);
		const pairs = upcoming
			.flatMap((round) => round.matches)
			.flatMap((match) => (match.pair ? [match.pair] : []));

		for (const pair of pairs) {
			await TournamentFactory.queuePair({
				tournamentId,
				pair,
				twitchAccount: CAST_ACCOUNT,
			});
		}

		return pairs;
	}

	async function startWithEveryPairQueued(
		tournamentId: number,
		bracketIdx: number,
	) {
		const pairs = await queueEveryPair(tournamentId);
		expect(pairs.length).toBeGreaterThan(0);

		await startBracketWithMutation(tournamentId, bracketIdx);
	}

	async function startBracketWithMutation(
		tournamentId: number,
		bracketIdx: number,
	) {
		const bracket = (await tournamentFromDB(tournamentId)).bracketByIdx(
			bracketIdx,
		);
		invariant(bracket?.preview, "expected the bracket to not be started yet");
		const rounds =
			bracket.type === "round_robin" || bracket.type === "swiss"
				? R.uniqueBy(bracket.data.round, (round) => round.number)
				: bracket.data.round;

		const response = await callMutationAnswer(
			() =>
				mutations.startBracket({
					tournamentId,
					bracketIdx,
					thirdPlaceMatchLinked: false,
					isRealtime: false,
					maps: rounds.map((round) =>
						teamPickedRoundMaps(round, RANKED_MODE_ORDER),
					),
				}),
			{ user: organizerId() },
		);
		expect(locationOf(response)).toBeNull();
	}

	/** Every queued pair is linked to the bracket's match of its two teams and held, and every playable match of the bracket was queued. */
	async function expectEveryPairResolvedToItsMatch(
		tournamentId: number,
		bracketIdx: number,
	) {
		const tournament = await tournamentFromDB(tournamentId);
		const bracket = tournament.bracketByIdx(bracketIdx);
		invariant(bracket && !bracket.preview);
		const queue = tournament.ctx.streamQueue;

		for (const entry of queue) {
			const match = bracket.data.match.find(
				(candidate) => candidate.id === entry.matchId,
			);
			invariant(match, `pair entry ${entry.id} was not resolved`);
			const pair = StreamQueue.pairOf(entry);
			invariant(pair, `entry ${entry.id} has no pair`);
			expect(
				StreamQueue.isSamePair(pair, [
					match.opponent1?.id ?? null,
					match.opponent2?.id ?? null,
				]),
			).toBe(true);
			expect(entry.isHeld).toBe(true);
			expect(entry.status).not.toBe("FLAGGED");
		}

		const playableMatchIds = bracket.data.match
			.filter(
				(match) =>
					typeof match.opponent1?.id === "number" &&
					typeof match.opponent2?.id === "number" &&
					!match.winnerSide,
			)
			.map((match) => match.id);
		expect(
			queue
				.map((entry) => entry.matchId)
				.toSorted((a, b) => (a ?? 0) - (b ?? 0)),
		).toEqual(playableMatchIds.toSorted((a, b) => a - b));
	}
});

describe("prepareMaps", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT);
	});

	test("rejects a mode order with a mode the tournament does not play", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		const rounds = await previewRounds(tournament.id);

		const response = await callMutationAnswer(
			() =>
				mutations.prepareMaps({
					tournamentId: tournament.id,
					bracketIdx: 0,
					thirdPlaceMatchLinked: false,
					eliminationTeamCount: undefined,
					maps: rounds.map((round) =>
						teamPickedRoundMaps(round, MODE_ORDER_WITH_UNPLAYED_MODE),
					),
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(
			response as Response,
			"Mode order includes a mode not played in the tournament",
		);
		expect(
			await TournamentRepository.findPreparedMapsById(tournament.id),
		).toBeUndefined();
	});

	test("saves the prepared mode orders of a team picked bracket", async () => {
		const tournament = await createTeamPickedTournament(organizerId());
		const rounds = await previewRounds(tournament.id);

		const response = await callMutationAnswer(
			() =>
				mutations.prepareMaps({
					tournamentId: tournament.id,
					bracketIdx: 0,
					thirdPlaceMatchLinked: false,
					eliminationTeamCount: undefined,
					maps: rounds.map((round) =>
						teamPickedRoundMaps(round, RANKED_MODE_ORDER),
					),
				}),
			{ user: organizerId() },
		);

		expect(locationOf(response)).toBeNull();

		const prepared = await TournamentRepository.findPreparedMapsById(
			tournament.id,
		);
		expect(prepared?.[0]?.maps.map((round) => round.modes)).toEqual(
			rounds.map(() => RANKED_MODE_ORDER),
		);
	});
});

describe("finalizeTournament", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	const finalize = (tournamentId: number) =>
		callMutationAnswer(
			() =>
				mutations.finalizeTournament({
					tournamentId,
					badgeReceivers: null,
					trophyReceiver: null,
				}),
			{ user: organizerId() },
		);

	const pathOf = (answer: unknown) => {
		const location = locationOf(answer);
		invariant(location, "Expected a redirect");

		return new URL(location, "http://localhost").pathname;
	};

	test("lands the organizer on the brackets page", async () => {
		const tournament = await TournamentFactory.createPlayed(
			{ authorId: organizerId(), minMembersPerTeam: 1 },
			{ teamRosters: users.ids(4).map((userId) => [userId]) },
		);

		const answer = await finalize(tournament.id);

		expect(pathOf(answer)).toBe(
			tournamentBracketsPage({ tournamentId: tournament.id }),
		);
		expect(
			(await tournamentFromDB(tournament.id)).ctx.isFinalized,
		).toBeTruthy();
	});

	test("lands the organizer of a league with several divisions on the divisions page", async () => {
		const tournament = await createTwoDivisionLeague({
			authorId: organizerId(),
			teamUserIds: users.ids(4),
			isPlayedOut: true,
		});

		const answer = await finalize(tournament.id);

		expect(pathOf(answer)).toBe(tournamentDivisionsPage(tournament.id));
		expect(
			(await tournamentFromDB(tournament.id)).ctx.isFinalized,
		).toBeTruthy();
	});
});

describe("overrideBracketProgression", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT + 1);
	});

	test("organizer of one tournament cannot override the progression of a team of another tournament", async () => {
		const own = await TournamentFactory.create({
			authorId: organizerId(),
			bracketProgression: POOLS_TO_SWISS,
			minMembersPerTeam: 1,
		});
		const other = await TournamentFactory.create({
			authorId: otherOrganizerId(),
			bracketProgression: POOLS_TO_SWISS,
			minMembersPerTeam: 1,
		});
		const otherTeam = await TournamentTeamFactory.create({
			tournamentId: other.id,
			memberUserIds: [users.id(2)],
		});
		const otherOverride = {
			tournamentTeamId: otherTeam.id,
			sourceBracketIdx: 0,
			destinationBracketIdx: 1,
		};
		await callMutationAnswer(
			() =>
				mutations.overrideBracketProgression({
					tournamentId: other.id,
					...otherOverride,
				}),
			{ user: otherOrganizerId() },
		);

		const response = await callMutationAnswer(
			() =>
				mutations.overrideBracketProgression({
					tournamentId: own.id,
					tournamentTeamId: otherTeam.id,
					sourceBracketIdx: 0,
					destinationBracketIdx: -1,
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(response as Response, "Invalid team id");
		expect(
			(await tournamentFromDB(other.id)).ctx.bracketProgressionOverrides,
		).toEqual([otherOverride]);
		expect(
			(await tournamentFromDB(own.id)).ctx.bracketProgressionOverrides,
		).toEqual([]);
	});
});

/** Single elimination tournament whose teams pick their own maps, every team checked in and ready to start. */
async function createTeamPickedTournament(
	authorId: number,
	{
		isLeague,
		bracketProgression,
	}: {
		isLeague?: boolean;
		bracketProgression?: TournamentSettings["bracketProgression"];
	} = {},
) {
	const tournament = await TournamentFactory.create(
		{
			authorId,
			minMembersPerTeam: 1,
			mapPickingStyle: "AUTO",
			...(bracketProgression ? { bracketProgression } : {}),
		},
		{ isLeague },
	);
	for (const userId of users.ids(TEAM_COUNT)) {
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [userId] },
			{ isCheckedIn: true },
		);
	}

	return tournament;
}

async function previewRounds(tournamentId: number) {
	const tournament = await tournamentFromDB(tournamentId);
	const bracket = tournament.bracketByIdx(0);
	invariant(bracket?.preview, "expected the bracket to not be started yet");

	return bracket.data.round;
}

function teamPickedRoundMaps(
	round: { id: number; section: RoundData["section"] },
	modes: ModeShort[],
) {
	return {
		roundId: round.id,
		section: round.section,
		count: 3 as const,
		type: "BEST_OF" as const,
		list: null,
		modes,
		pickBan: null,
		customFlow: null,
	};
}

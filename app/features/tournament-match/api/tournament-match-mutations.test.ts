import * as R from "remeda";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchScheduleFactory from "~/db/seed/factories/TournamentMatchScheduleFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentMatchToRequestFactory from "~/db/seed/factories/TournamentMatchToRequestFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { POST as removeMemberViaApi } from "~/features/api-public/routes/tournament.$id.teams.$teamId.remove-member";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { POST as sendChatMessage } from "~/features/chat/routes/api.chat.rooms.$id.messages";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as bracketQueries from "~/features/tournament-bracket/api/tournament-bracket-queries";
import {
	tournamentDataCached,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import {
	CAST_ACCOUNT,
	createStartedTournament,
} from "~/features/tournament-stream-queue/tests/fixtures";
import { databaseTimestampNow } from "~/utils/dates";
import {
	assertResponseErrored,
	callHandler,
	callMutationAnswer,
	readQuery,
	type TestUser,
} from "~/utils/Test";
import * as TournamentMatchRepository from "../TournamentMatchRepository.server";
import { startMatchOfAdminTeam } from "../tests/fixtures";
import * as mutations from "./tournament-match-mutations";
import * as queries from "./tournament-match-queries";

const ROSTER_SIZE = 4;
const DAY_SECONDS = 24 * 60 * 60;
const UNPLAYABLE_SET_ERROR =
	"Set can't be played before a time is agreed and its round is playable";

/** The other pages a changed result shows on, kept in the router's cache. */
const RESULTS_SHOWN = [
	bracketQueries.tournamentBracketView.key,
	tournamentQueries.tournamentResults.key,
	tournamentQueries.tournamentTeamPage.key,
];
/** What a game report leaving the set going has the page refetch. */
const MATCH_RESULTS_CHANGED = [
	queries.tournamentMatchDetails.key,
	queries.tournamentMatches.key,
	...RESULTS_SHOWN,
	queries.tournamentMatchReportedWeapons.key,
];
/** What a game report ending the set has the page refetch: the brackets' state too. */
const BRACKET_PROGRESSED = [
	...MATCH_RESULTS_CHANGED,
	tournamentQueries.tournamentBracketsState.key,
];

/** The queries a mutation's answer has the page refetch. */
const revalidatedQueries = (answer: Response) =>
	answer.headers.get("X-Revalidate")?.split(",") ?? [];

type MatchRef = { tournamentId: number; matchId: number };

const loadMatch = ({ tournamentId, matchId }: MatchRef) =>
	readQuery(() =>
		queries.tournamentMatchDetails(String(tournamentId), String(matchId)),
	);

/** For the LAN, league and helpdesk tournaments, the first one their organizer (and as the first user created, the admin). */
const users = UserFactory.pool();
const organizerId = () => users.id(1);

/** The players of the set of {@link startMatchOfAdminTeam}, its organizer created apart from them for their pinned id. */
const players = UserFactory.pool();
const poolCaptainId = () => players.id(10);
const streamerId = () => players.id(11);

let page: Awaited<ReturnType<typeof startMatchOfAdminTeam>>;

const startPage = async () => {
	page = await startMatchOfAdminTeam(players, 11);
};

const pageMatch = (): MatchRef => ({
	tournamentId: page.tournamentId,
	matchId: page.matchId,
});

/** Team one's first four members, the ones it fields when it has to pick. */
const activeRoster = () => [page.organizerId, ...players.ids(ROSTER_SIZE - 1)];

const reportScore = ({
	position,
	match = pageMatch(),
	winnerTeamId = page.teamOneId,
	user = "admin",
}: {
	position: number;
	match?: MatchRef;
	winnerTeamId?: number;
	user?: TestUser;
}) =>
	callMutationAnswer(
		() => mutations.reportScore({ ...match, position, winnerTeamId }),
		{ user },
	);

const undoReportScore = ({
	position,
	user = "admin",
}: {
	position: number;
	user?: TestUser;
}) =>
	callMutationAnswer(
		() => mutations.undoReportScore({ ...pageMatch(), position }),
		{ user },
	);

const setActiveRoster = ({
	teamId = page.teamOneId,
	roster = activeRoster(),
	user = "admin",
}: {
	teamId?: number;
	roster?: number[];
	user?: TestUser;
} = {}) =>
	callMutationAnswer(
		() => mutations.setActiveRoster({ ...pageMatch(), teamId, roster }),
		{ user },
	);

const reopenMatch = (match: MatchRef, user: TestUser = organizerId()) =>
	callMutationAnswer(() => mutations.reopenMatch(match), { user });

const removeMember = ({ userId, teamId }: { userId: number; teamId: number }) =>
	callHandler(removeMemberViaApi, {
		user: "admin",
		params: { id: String(page.tournamentId), teamId: String(teamId) },
		body: { userId },
	});

const createTournamentTeam = (
	forTournamentId: number,
	memberUserIds: number[],
) =>
	TournamentTeamFactory.create(
		{ tournamentId: forTournamentId, memberUserIds },
		{ isCheckedIn: true },
	);

const opponentOneOf = async ({ tournamentId, matchId }: MatchRef) => {
	const teamId = (
		await tournamentFromDB(tournamentId)
	).brackets[0].data.match.find((match) => match.id === matchId)?.opponent1?.id;
	if (!teamId) throw new Error("Semifinal has no team");

	return teamId;
};

/** A league set between two teams, `reporterId` on team one; its round playable from `isPlayableAt`. */
const startLeagueSet = async ({
	isPlayableAt = null,
	scheduledAt = null,
}: {
	isPlayableAt?: number | null;
	scheduledAt?: number | null;
}) => {
	const league = await TournamentFactory.create(
		{ authorId: organizerId() },
		{ isLeague: true },
	);
	const teamOne = users.ids().slice(1, 5);
	const teamTwo = users.ids().slice(5, 9);
	const { id: winnerTeamId } = await createTournamentTeam(league.id, teamOne);
	await createTournamentTeam(league.id, teamTwo);
	const [match] = await TournamentFactory.startBracket(league.id, {
		isPlayableAt: () => isPlayableAt,
	});
	if (scheduledAt !== null) {
		await TournamentMatchScheduleFactory.schedule({
			matchId: match.id,
			scheduledAt,
		});
	}

	return {
		winnerTeamId,
		match: { tournamentId: league.id, matchId: match.id },
	};
};
const leagueReporterId = () => users.id(2);

/** A started single elimination bracket of four teams, the helpdesk on unless `helpdesk` is false; its first semifinal. */
const startHelpdeskTournament = async ({ helpdesk = true } = {}) => {
	const tournament = await TournamentFactory.create({
		authorId: organizerId(),
		helpdesk: helpdesk ? { enabled: true, readBeforeAsking: null } : undefined,
	});
	for (const memberUserIds of R.chunk(users.ids().slice(1), 4)) {
		await createTournamentTeam(tournament.id, memberUserIds);
	}
	await TournamentFactory.startBracket(tournament.id);
	const { matchId, teamId } = await TournamentFactory.firstPlayableMatch(
		tournament.id,
	);
	const match = await TournamentMatchRepository.findMatchById(matchId);
	const memberOf = (ofTeam: boolean) =>
		match!.players.find(
			(player) => (player.tournamentTeamId === teamId) === ofTeam,
		)!.id;
	const playingUserIds = match!.players.map((player) => player.id);

	return {
		matchId,
		teamId,
		match: { tournamentId: tournament.id, matchId },
		memberId: memberOf(true),
		opponentId: memberOf(false),
		outsiderId: users
			.ids()
			.slice(1)
			.find((userId) => !playingUserIds.includes(userId))!,
	};
};

const openToRequest = (matchId: number) =>
	TournamentMatchRepository.findOpenToRequestByMatchId(matchId);

const requestTo = (match: MatchRef, user: TestUser) =>
	callMutationAnswer(() => mutations.requestTo(match), { user });

const addMatchStaff = async () => {
	await TournamentStaffFactory.create({
		tournamentId: page.tournamentId,
		userId: poolCaptainId(),
		role: "POOL_CAPTAIN",
	});
	await TournamentStaffFactory.create({
		tournamentId: page.tournamentId,
		userId: streamerId(),
		role: "STREAMER",
	});
};

describe("reportScore", () => {
	describe("on a set of a team with subs", () => {
		beforeEach(startPage);

		test("returns results for an in-progress match with correct fields", async () => {
			await setActiveRoster();
			await reportScore({ position: 0 });

			const data = await loadMatch(pageMatch());

			expect(data.results.length).toBe(1);

			const result = data.results[0];
			const playing = [...activeRoster(), ...players.ids(9).slice(5)];

			expect(result.stageId).toBe(1);
			expect(result.mode).toBe("SZ");
			expect(
				result.participants.every((participant) =>
					playing.includes(participant.userId),
				),
				"Result participants should only include active roster user ids",
			).toBeTruthy();
			expect(result.ko).toBe(null);
			expect(result.winnerTeamId).toBe(page.teamOneId);
		});

		test("returns results for a completed match", async () => {
			await setActiveRoster();
			await reportScore({ position: 0 });
			await reportScore({ position: 1 });

			const data = await loadMatch(pageMatch());

			expect(data.results.length).toBe(2);
		});

		test("the match is over once its deciding game is reported", async () => {
			await setActiveRoster();
			await reportScore({ position: 0 });
			await reportScore({ position: 1 });

			const data = await loadMatch(pageMatch());

			expect(data.matchIsOver).toBe(true);
		});

		test("a game report leaving the set going only changes match results", async () => {
			await setActiveRoster();

			expect(revalidatedQueries(await reportScore({ position: 0 }))).toEqual(
				MATCH_RESULTS_CHANGED,
			);
		});

		test("a game report ending the set changes the brackets' state too", async () => {
			await setActiveRoster();
			await reportScore({ position: 0 });

			expect(revalidatedQueries(await reportScore({ position: 1 }))).toEqual(
				BRACKET_PROGRESSED,
			);
		});

		test("returns error if trying to report score without active roster", async () => {
			const res = await reportScore({ position: 0 });

			assertResponseErrored(res, "Team one has no active roster");
		});

		test("wipes active roster if member in it removed by tournament admin", async () => {
			await setActiveRoster();

			await removeMember({ teamId: page.teamOneId, userId: players.id(1) });

			const res = await reportScore({ position: 0 });
			assertResponseErrored(res, "Team one has no active roster");
		});

		test("retains active roster if member removed by tournament admin was not in it", async () => {
			await setActiveRoster();

			// team one's sixth member, so not one of the four it fields
			await removeMember({ teamId: page.teamOneId, userId: players.id(5) });

			const res = await reportScore({ position: 0 });

			expect(revalidatedQueries(res)).toEqual(MATCH_RESULTS_CHANGED);
		});

		test("does not require setting active roster if both teams have no subs", async () => {
			const tournament = await TournamentFactory.create({
				authorId: page.organizerId,
			});
			const subLessTeam = await createTournamentTeam(tournament.id, [
				page.organizerId,
				...players.ids(ROSTER_SIZE - 1),
			]);
			await createTournamentTeam(
				tournament.id,
				players.ids(ROSTER_SIZE * 2 - 1).slice(3),
			);

			const [match] = await TournamentFactory.startBracket(tournament.id);

			const res = await reportScore({
				position: 0,
				match: { tournamentId: tournament.id, matchId: match.id },
				winnerTeamId: subLessTeam.id,
			});

			expect(revalidatedQueries(res)).toEqual(MATCH_RESULTS_CHANGED);
		});

		test("returns error when reporting score for a match waiting on previous matches", async () => {
			await setActiveRoster();
			// a state an earlier match of a larger bracket puts this row in, not one it was created in
			// biome-ignore lint/plugin: written rather than seeded, see above
			await db
				.updateTable("TournamentMatch")
				.set({ opponentOne: JSON.stringify({ id: null }) })
				.where("id", "=", page.matchId)
				.execute();

			const res = await reportScore({ position: 0 });

			assertResponseErrored(res, "Match is locked");
		});

		test("a pool captain reports a score of a match they don't play in", async () => {
			await addMatchStaff();
			await setActiveRoster();

			const res = await reportScore({ position: 0, user: poolCaptainId() });

			expect(revalidatedQueries(res)).toEqual(MATCH_RESULTS_CHANGED);
			const result = await db
				.selectFrom("TournamentMatchGameResult")
				.select("reporterId")
				.where("matchId", "=", page.matchId)
				.executeTakeFirstOrThrow();
			expect(result.reporterId).toBe(poolCaptainId());
		});

		test("a streamer reports a score too", async () => {
			await addMatchStaff();
			await setActiveRoster();

			const res = await reportScore({ position: 0, user: streamerId() });

			expect(revalidatedQueries(res)).toEqual(MATCH_RESULTS_CHANGED);
		});
	});

	describe("on a LAN", () => {
		beforeEach(async () => {
			await users.create(17);
		});

		test("puts the next playable match on the station the finished set freed", async () => {
			const {
				tournamentId,
				stationIds: [stationId],
				semifinalIds: [first, second],
			} = await createStartedLanTournament({
				authorId: organizerId(),
				teamRosters: R.chunk(users.ids().slice(1), 4),
				stationNames: ["Main stage"],
			});
			await TournamentMatchStationFactory.create({ matchId: first, stationId });
			const firstMatch = { tournamentId, matchId: first };
			const winnerTeamId = await opponentOneOf(firstMatch);

			for (const position of [0, 1]) {
				await reportScore({
					position,
					match: firstMatch,
					winnerTeamId,
					user: organizerId(),
				});
			}

			expect(
				await TournamentStationRepository.findMatchPlacementsByTournamentId(
					tournamentId,
				),
			).toEqual([
				{ matchId: first, stationId, isAutoAssigned: 0 },
				{ matchId: second, stationId, isAutoAssigned: 1 },
			]);
		});

		test("puts the next match of the stream queue on stream once the on-stream match is over", async () => {
			const {
				tournamentId,
				stationIds: [streamStationId],
				semifinalIds: [first, second],
			} = await createStartedLanTournament({
				authorId: organizerId(),
				teamRosters: R.chunk(users.ids().slice(1), 4),
				stationNames: ["Main stage"],
				streamAccount: CAST_ACCOUNT,
			});
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: first,
				twitchAccount: CAST_ACCOUNT,
			});
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: second,
				twitchAccount: CAST_ACCOUNT,
			});
			const firstMatch = { tournamentId, matchId: first };
			const winnerTeamId = await opponentOneOf(firstMatch);
			const onStream = async () =>
				(await tournamentFromDB(tournamentId)).ctx.streamQueue.flatMap(
					(entry) => (entry.isOnStream ? [entry.matchId] : []),
				);
			const report = (position: number) =>
				reportScore({
					position,
					match: firstMatch,
					winnerTeamId,
					user: organizerId(),
				});

			await report(0);

			expect(await onStream()).toEqual([first]);

			await report(1);

			expect(await onStream()).toEqual([second]);
			expect(
				await TournamentStationRepository.findMatchPlacementsByTournamentId(
					tournamentId,
				),
			).toEqual([
				{ matchId: second, stationId: streamStationId, isAutoAssigned: 0 },
			]);
		});
	});

	describe("on a league set", () => {
		beforeEach(async () => {
			await users.create(9);
		});

		test.each([
			{ why: "no agreed time", isPlayableAt: null, scheduledAt: null },
			{
				why: "an agreed time before the round is playable",
				isPlayableAt: databaseTimestampNow() + 3 * DAY_SECONDS,
				scheduledAt: databaseTimestampNow() + 4 * DAY_SECONDS,
			},
		])("rejects a report on a set with $why", async (set) => {
			const { match, winnerTeamId } = await startLeagueSet(set);

			const response = await reportScore({
				position: 0,
				match,
				winnerTeamId,
				user: leagueReporterId(),
			});

			assertResponseErrored(response, UNPLAYABLE_SET_ERROR);
			expect(
				await TournamentMatchRepository.findResultsByMatchId(match.matchId),
			).toEqual([]);
		});

		test("records a report on a set with an agreed time in a playable round", async () => {
			const { match, winnerTeamId } = await startLeagueSet({
				scheduledAt: databaseTimestampNow() + DAY_SECONDS,
			});

			await reportScore({
				position: 0,
				match,
				winnerTeamId,
				user: leagueReporterId(),
			});

			expect(
				await TournamentMatchRepository.findResultsByMatchId(match.matchId),
			).toHaveLength(1);
		});
	});

	describe("with an open TO request", () => {
		beforeEach(async () => {
			await users.create(17);
		});

		test("keeps the request open when the set ends, for an organizer to answer", async () => {
			const { matchId, teamId, match, memberId } =
				await startHelpdeskTournament();
			await TournamentMatchToRequestFactory.create({
				matchId,
				tournamentTeamId: teamId,
				requestedByUserId: memberId,
			});

			for (const position of [0, 1]) {
				await reportScore({
					position,
					match,
					winnerTeamId: teamId,
					user: organizerId(),
				});
			}

			expect(await openToRequest(matchId)).toBeDefined();
		});

		test("keeps the request open while the set goes on", async () => {
			const { matchId, teamId, match, memberId } =
				await startHelpdeskTournament();
			await TournamentMatchToRequestFactory.create({
				matchId,
				tournamentTeamId: teamId,
				requestedByUserId: memberId,
			});

			await reportScore({
				position: 0,
				match,
				winnerTeamId: teamId,
				user: organizerId(),
			});

			expect(await openToRequest(matchId)).toBeDefined();
		});
	});
});

describe("undoReportScore", () => {
	beforeEach(startPage);

	test("removes the last game of a set still being played", async () => {
		await setActiveRoster();
		await reportScore({ position: 0 });

		await undoReportScore({ position: 0 });

		expect((await loadMatch(pageMatch())).results).toHaveLength(0);
	});

	test("broadcasts a change of match results only, as the bracket has not progressed", async () => {
		await setActiveRoster();
		await reportScore({ position: 0 });
		const send = vi.spyOn(ChatSystemMessage, "send");
		onTestFinished(() => send.mockRestore());

		await undoReportScore({ position: 0 });

		const scopes = send.mock.calls
			.flatMap(([messages]) => messages)
			.map((message) => message.revalidateScope);
		expect(R.unique(scopes)).toEqual(["MATCH_RESULTS"]);
	});

	test("returns error once the set is over", async () => {
		await setActiveRoster();
		await reportScore({ position: 0 });
		await reportScore({ position: 1 });

		const res = await undoReportScore({ position: 1 });

		assertResponseErrored(res);
		const data = await loadMatch(pageMatch());
		expect(data.results).toHaveLength(2);
		expect(data.matchIsOver).toBe(true);
	});

	test("a pool captain undoes a reported score", async () => {
		await addMatchStaff();
		await setActiveRoster();
		await reportScore({ position: 0 });

		const res = await undoReportScore({ position: 0, user: poolCaptainId() });

		expect(revalidatedQueries(res)).toEqual([
			queries.tournamentMatchDetails.key,
			queries.tournamentMatches.key,
			...RESULTS_SHOWN,
		]);
		expect((await loadMatch(pageMatch())).results).toHaveLength(0);
	});
});

describe("endSet, reopenMatch and updateReportedScore", () => {
	beforeEach(startPage);

	const endSet = () =>
		mutations.endSet({ ...pageMatch(), winnerTeamId: page.teamOneId });

	const editResult = async () => {
		const [result] = await TournamentMatchRepository.findResultsByMatchId(
			page.matchId,
		);

		return mutations.updateReportedScore({
			...pageMatch(),
			resultId: result.id,
			rosters: [activeRoster(), players.ids(9).slice(5)],
		});
	};

	test.each([
		{ why: "ending the set", reportedCount: 0, change: endSet },
		{
			why: "reopening the set",
			reportedCount: 2,
			change: () => mutations.reopenMatch(pageMatch()),
		},
		{ why: "editing a game", reportedCount: 1, change: editResult },
	])(
		"$why refreshes the brackets, results and team pages",
		async ({ reportedCount, change }) => {
			await setActiveRoster();
			for (let position = 0; position < reportedCount; position++) {
				await reportScore({ position });
			}

			const revalidated = await callMutationAnswer(
				async () => revalidatedQueries((await change()) as unknown as Response),
				{ user: "admin" },
			);

			expect(revalidated).toEqual(expect.arrayContaining(RESULTS_SHOWN));
		},
	);
});

describe("reportWeapon", () => {
	beforeEach(startPage);

	test("reports the weapon without having the tournament's cached data loaded again", async () => {
		const { tournamentId, matchId } = pageMatch();
		const cachedData = await tournamentDataCached(tournamentId);

		const response = await callMutationAnswer(
			() =>
				mutations.reportWeapon({ ...pageMatch(), mapIndex: 0, weaponSplId: 0 }),
			{ user: "admin" },
		);

		expect(revalidatedQueries(response)).toEqual([
			queries.tournamentMatchReportedWeapons.key,
		]);
		expect(
			await readQuery(() =>
				queries.tournamentMatchReportedWeapons(
					String(tournamentId),
					String(matchId),
				),
			),
		).toHaveLength(1);
		expect(await tournamentDataCached(tournamentId)).toBe(cachedData);
	});
});

describe("setActiveRoster", () => {
	beforeEach(startPage);

	test("returns error if submitted active roster contains user id not in the team", async () => {
		const res = await setActiveRoster({
			roster: [...activeRoster().slice(0, ROSTER_SIZE - 1), players.id(6)],
		});

		assertResponseErrored(res, "Invalid roster");
	});

	test("returns error if submitted team is of another tournament", async () => {
		const otherTournament = await TournamentFactory.create({
			authorId: page.organizerId,
		});
		const otherTeam = await createTournamentTeam(
			otherTournament.id,
			players.ids(ROSTER_SIZE),
		);

		const res = await setActiveRoster({
			teamId: otherTeam.id,
			roster: players.ids(ROSTER_SIZE),
		});

		assertResponseErrored(res, "Invalid team id");
	});

	test("returns error if submitted active roster has the same player twice", async () => {
		const res = await setActiveRoster({
			roster: [
				page.organizerId,
				page.organizerId,
				page.organizerId,
				page.organizerId,
			],
		});

		assertResponseErrored(res);
	});

	test("returns error if submitted active roster is not of correct length", async () => {
		const res = await setActiveRoster({
			roster: activeRoster().slice(0, ROSTER_SIZE - 1),
		});

		assertResponseErrored(res, "Invalid roster length");
	});

	test("a pool captain sets an active roster of a match they don't play in", async () => {
		await addMatchStaff();
		await setActiveRoster();
		const roster = players.ids(5).slice(1);

		const res = await setActiveRoster({ roster, user: poolCaptainId() });

		expect(revalidatedQueries(res)).toEqual([
			queries.tournamentMatchDetails.key,
			tournamentQueries.tournamentLayout.key,
		]);
		const team = await db
			.selectFrom("TournamentTeam")
			.select("activeRosterUserIds")
			.where("id", "=", page.teamOneId)
			.executeTakeFirstOrThrow();
		expect(team.activeRosterUserIds).toEqual(roster);
	});
});

describe("banPick", () => {
	test("rejects a pick/ban on a set with no agreed time", async () => {
		await users.create(9);
		const { match } = await startLeagueSet({});

		const response = await callMutationAnswer(
			() =>
				mutations.banPick({ ...match, pickBanEventCount: 0, mapListIndex: 0 }),
			{ user: leagueReporterId() },
		);

		assertResponseErrored(response, UNPLAYABLE_SET_ERROR);
	});

	describe("on a BAN_2 set", () => {
		/** Two maps more than the set's length, so both teams get to ban one. */
		const BAN_2_MAPS = {
			count: 3,
			type: "BEST_OF",
			pickBan: "BAN_2",
			list: ([1, 2, 3, 4, 5] as const).map((stageId) => ({
				mode: "SZ" as const,
				stageId,
			})),
		} satisfies TournamentFactory.RoundMaps;

		let pickBanMatch: MatchRef;
		/** Not the captain of the team whose turn it is to ban. */
		let banningTeamMemberId: number;
		let otherTeamMemberId: number;

		const ban = (user: number, { mapListIndex = 0 } = {}) =>
			callMutationAnswer(
				() =>
					mutations.banPick({
						...pickBanMatch,
						pickBanEventCount: 0,
						mode: "SZ",
						stageId: 1,
						mapListIndex,
					}),
				{ user },
			);

		beforeEach(async () => {
			await startPage();

			const tournament = await TournamentFactory.create({
				authorId: page.organizerId,
			});
			const teamA = await createTournamentTeam(
				tournament.id,
				players.ids(ROSTER_SIZE),
			);
			await createTournamentTeam(
				tournament.id,
				players.ids(ROSTER_SIZE * 2).slice(ROSTER_SIZE),
			);

			const [match] = await TournamentFactory.startBracket(tournament.id, {
				maps: BAN_2_MAPS,
			});
			pickBanMatch = { tournamentId: tournament.id, matchId: match.id };

			const data = await loadMatch(pickBanMatch);
			const teamABansFirst = data.match.opponentTwo?.id === teamA.id;

			// second member of a team, so never its captain
			banningTeamMemberId = teamABansFirst
				? players.id(2)
				: players.id(ROSTER_SIZE + 2);
			otherTeamMemberId = teamABansFirst
				? players.id(ROSTER_SIZE + 2)
				: players.id(2);
		});

		test("lets a team member who is not the captain ban", async () => {
			const res = await ban(banningTeamMemberId);

			expect(revalidatedQueries(res)).toEqual([
				queries.tournamentMatchDetails.key,
			]);

			const data = await loadMatch(pickBanMatch);
			expect(data.pickBanEvents.length).toBe(1);
			expect(data.pickBanEvents[0].type).toBe("BAN");
			expect(data.pickBanEvents[0].stageId).toBe(1);
			expect(
				data.mapList?.map((map) => Boolean(map.bannedByTournamentTeamId)),
			).toEqual([true, false, false, false, false]);
		});

		test("returns error if a BAN_2 ban doesn't say which map list entry it bans", async () => {
			const res = await callMutationAnswer(
				() =>
					mutations.banPick({
						...pickBanMatch,
						pickBanEventCount: 0,
						mode: "SZ",
						stageId: 1,
					}),
				{ user: banningTeamMemberId },
			);

			assertResponseErrored(res, "Map list index is required");
		});

		test("returns error if a member of the team not in turn bans", async () => {
			const res = await ban(otherTeamMemberId);

			assertResponseErrored(res, "Unauthorized");
		});

		test("ignores a ban sent from a page that didn't show the previous ban yet", async () => {
			await ban(banningTeamMemberId);

			const res = await ban(banningTeamMemberId, { mapListIndex: 1 });

			// just refreshes the page
			expect(revalidatedQueries(res)).toEqual([
				queries.tournamentMatchDetails.key,
			]);
			const data = await loadMatch(pickBanMatch);
			expect(data.pickBanEvents.length).toBe(1);
		});
	});
});

describe("reopenMatch", () => {
	describe("of a four team bracket", () => {
		beforeEach(async () => {
			await users.create(17);
		});

		test("puts the reopened match back in front of the stream queue the station has moved on from", async () => {
			const {
				tournamentId,
				semifinalIds: [first, second],
				finalId,
			} = await createStartedLanTournament({
				authorId: organizerId(),
				teamRosters: R.chunk(users.ids().slice(1), 4),
				stationNames: ["Main stage", "Station 2"],
				streamAccount: CAST_ACCOUNT,
			});
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: first,
				twitchAccount: CAST_ACCOUNT,
			});
			for (const matchId of [finalId, second]) {
				await TournamentFactory.queueMatch({
					tournamentId,
					matchId,
					twitchAccount: CAST_ACCOUNT,
				});
			}
			const firstMatch = { tournamentId, matchId: first };
			const winnerTeamId = await opponentOneOf(firstMatch);
			const streamQueue = async () =>
				(await tournamentFromDB(tournamentId)).ctx.streamQueue.map((entry) => ({
					matchId: entry.matchId,
					isOnStream: entry.isOnStream,
				}));
			for (const position of [0, 1]) {
				await reportScore({
					position,
					match: firstMatch,
					winnerTeamId,
					user: organizerId(),
				});
			}
			expect(await streamQueue()).toEqual([
				{ matchId: finalId, isOnStream: false },
				{ matchId: second, isOnStream: true },
			]);

			await reopenMatch(firstMatch);

			expect(await streamQueue()).toEqual([
				{ matchId: first, isOnStream: false },
				{ matchId: finalId, isOnStream: false },
				{ matchId: second, isOnStream: true },
			]);
		});

		test("queues the reopened match behind the one played on its station now", async () => {
			const {
				tournamentId,
				stationIds: [stationId],
				semifinalIds: [first, second],
			} = await createStartedLanTournament({
				authorId: organizerId(),
				teamRosters: R.chunk(users.ids().slice(1), 4),
				stationNames: ["Main stage"],
				autoAssign: false,
			});
			await TournamentMatchStationFactory.create({ matchId: first, stationId });
			await TournamentMatchStationFactory.create({
				matchId: second,
				stationId,
			});
			const firstMatch = { tournamentId, matchId: first };
			const winnerTeamId = await opponentOneOf(firstMatch);

			for (const position of [0, 1]) {
				await reportScore({
					position,
					match: firstMatch,
					winnerTeamId,
					user: organizerId(),
				});
			}
			await reopenMatch(firstMatch);

			expect(
				await TournamentStationRepository.findMatchPlacementsByTournamentId(
					tournamentId,
				),
			).toEqual([
				{ matchId: second, stationId, isAutoAssigned: 0 },
				{ matchId: first, stationId, isAutoAssigned: 0 },
			]);
		});

		test("a held stream queue entry doesn't hold its match once the match has other teams", async () => {
			const {
				tournamentId,
				semifinalIds: [first],
				finalId,
			} = await createStartedTournament({
				authorId: organizerId(),
				teamRosters: R.chunk(users.ids().slice(1), 4),
			});
			const firstSemifinal = () =>
				tournamentFromDB(tournamentId).then(
					(tournament) =>
						tournament.brackets[0].data.match.find(
							(match) => match.id === first,
						)!,
				);
			await TournamentFactory.playMatches(tournamentId);
			const { opponent1, opponent2, winnerSide } = await firstSemifinal();
			const loserTeamId =
				winnerSide === "opponent1" ? opponent2?.id : opponent1?.id;
			if (!loserTeamId) throw new Error("Semifinal has no loser");
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: finalId,
				twitchAccount: CAST_ACCOUNT,
				isHeld: true,
			});
			const firstMatch = { tournamentId, matchId: first };

			await reopenMatch(firstMatch);
			for (const position of [1, 2]) {
				await reportScore({
					position,
					match: firstMatch,
					winnerTeamId: loserTeamId,
					user: organizerId(),
				});
			}

			const after = await tournamentFromDB(tournamentId);
			expect(after.streamQueueEntryByMatchId(finalId)).toMatchObject({
				isHeld: true,
				status: "FLAGGED",
			});
			expect(after.matchStatusById(finalId)).toBe("STARTED");
			expect(after.isMatchHeldForCast(finalId)).toBe(false);
		});

		test("clears the request of a match a reopened previous set takes a team back out of", async () => {
			const { match } = await startHelpdeskTournament();
			const { tournamentId } = match;
			const [semifinal] = await TournamentFactory.playMatches(tournamentId);
			const final = await TournamentFactory.firstPlayableMatch(tournamentId);
			const finalMemberId = (await TournamentMatchRepository.findMatchById(
				final.matchId,
			))!.players.find(
				(player) => player.tournamentTeamId === final.teamId,
			)!.id;
			await TournamentMatchToRequestFactory.create({
				matchId: final.matchId,
				tournamentTeamId: final.teamId,
				requestedByUserId: finalMemberId,
			});

			await reopenMatch({ tournamentId, matchId: semifinal.id });

			expect(await openToRequest(final.matchId)).toBeUndefined();
		});
	});

	describe("of a play all set", () => {
		const PLAY_ALL_MAPS = {
			count: 3,
			type: "PLAY_ALL",
			list: ([1, 2, 3] as const).map((stageId) => ({
				mode: "SZ" as const,
				stageId,
			})),
		} satisfies TournamentFactory.RoundMaps;

		let playAllMatch: MatchRef;
		let teamA: { id: number };
		let teamB: { id: number };

		const reportPlayAllScore = (position: number, winnerTeamId: number) =>
			reportScore({ position, winnerTeamId, match: playAllMatch });

		beforeEach(async () => {
			await startPage();

			const tournament = await TournamentFactory.create({
				authorId: page.organizerId,
			});
			teamA = await createTournamentTeam(
				tournament.id,
				players.ids(ROSTER_SIZE),
			);
			teamB = await createTournamentTeam(
				tournament.id,
				players.ids(ROSTER_SIZE * 2).slice(ROSTER_SIZE),
			);

			const [match] = await TournamentFactory.startBracket(tournament.id, {
				maps: PLAY_ALL_MAPS,
			});
			playAllMatch = { tournamentId: tournament.id, matchId: match.id };
		});

		test("removes the last game's score when the set loser won the last game", async () => {
			await reportPlayAllScore(0, teamA.id);
			await reportPlayAllScore(1, teamA.id);
			await reportPlayAllScore(2, teamB.id);

			await reopenMatch(playAllMatch, "admin");

			const data = await loadMatch(playAllMatch);
			const scoreOf = (teamId: number) =>
				[data.match.opponentOne, data.match.opponentTwo].find(
					(opponent) => opponent?.id === teamId,
				)?.score;

			expect(data.results.map((result) => result.winnerTeamId)).toEqual([
				teamA.id,
				teamA.id,
			]);
			expect(scoreOf(teamA.id)).toBe(2);
			expect(scoreOf(teamB.id)).toBe(0);
		});
	});
});

describe("requestTo", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("opens a request for the team of the member asking", async () => {
		const { matchId, teamId, match, memberId } =
			await startHelpdeskTournament();

		await requestTo(match, memberId);

		expect(await openToRequest(matchId)).toMatchObject({
			tournamentTeamId: teamId,
			requestedByUserId: memberId,
		});
	});

	test("keeps the first request when the other team asks too", async () => {
		const { matchId, teamId, match, memberId, opponentId } =
			await startHelpdeskTournament();

		await requestTo(match, memberId);
		const response = await requestTo(match, opponentId);

		// just refreshes the page
		expect(revalidatedQueries(response)).toEqual([
			queries.tournamentMatchDetails.key,
		]);
		expect(await openToRequest(matchId)).toMatchObject({
			tournamentTeamId: teamId,
		});
	});

	test("refuses a request from someone not playing in the match", async () => {
		const { matchId, match, outsiderId } = await startHelpdeskTournament();

		const response = await requestTo(match, outsiderId);

		assertResponseErrored(response, "Can't request a TO");
		expect(await openToRequest(matchId)).toBeUndefined();
	});

	test("refuses a request while the tournament's helpdesk is off", async () => {
		const { matchId, match, memberId } = await startHelpdeskTournament({
			helpdesk: false,
		});

		const response = await requestTo(match, memberId);

		assertResponseErrored(response, "Can't request a TO");
		expect(await openToRequest(matchId)).toBeUndefined();
	});

	test("opens a request on a finished set", async () => {
		const { matchId, teamId, match, opponentId } =
			await startHelpdeskTournament();
		for (const position of [0, 1]) {
			await reportScore({
				position,
				match,
				winnerTeamId: teamId,
				user: organizerId(),
			});
		}

		await requestTo(match, opponentId);

		expect(await openToRequest(matchId)).toBeDefined();
	});
});

describe("clearToRequest", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	const startWithOpenRequest = async () => {
		const started = await startHelpdeskTournament();
		await TournamentMatchToRequestFactory.create({
			matchId: started.matchId,
			tournamentTeamId: started.teamId,
			requestedByUserId: started.memberId,
		});

		return started;
	};

	test.each([
		{ why: "the requesting team", clearer: "member" as const },
		{ why: "the other team", clearer: "opponent" as const },
	])("refuses clearing the request by $why", async ({ clearer }) => {
		const { matchId, match, memberId, opponentId } =
			await startWithOpenRequest();

		const response = await callMutationAnswer(
			() => mutations.clearToRequest(match),
			{ user: clearer === "member" ? memberId : opponentId },
		);

		assertResponseErrored(response, "Not an organizer");
		expect(await openToRequest(matchId)).toBeDefined();
	});

	test("clears the request by an organizer", async () => {
		const { matchId, match } = await startWithOpenRequest();

		await callMutationAnswer(() => mutations.clearToRequest(match), {
			user: organizerId(),
		});

		expect(await openToRequest(matchId)).toBeUndefined();
	});

	test.each([
		{
			why: "an organizer's message closes it, recording them as the one who took it",
			writer: "organizer" as const,
		},
		{ why: "a player's message leaves it open", writer: "player" as const },
	])("in the match chat $why", async ({ writer }) => {
		const { matchId, opponentId } = await startWithOpenRequest();
		const { chatRoomId } = (await TournamentMatchRepository.findMatchById(
			matchId,
		))!;
		const writerId = writer === "organizer" ? organizerId() : opponentId;

		await callHandler(sendChatMessage, {
			user: writerId,
			params: { id: String(chatRoomId) },
			body: { publicId: "aaaaaaaaaa", contents: "on my way" },
		});

		const open = await openToRequest(matchId);
		if (writer === "organizer") {
			expect(open).toBeUndefined();
			expect(
				await db
					.selectFrom("TournamentMatchToRequest")
					.select("clearedByUserId")
					.where("matchId", "=", matchId)
					.executeTakeFirst(),
			).toEqual({ clearedByUserId: organizerId() });
		} else {
			expect(open).toBeDefined();
		}
	});
});

describe("reportWeapon", () => {
	beforeEach(startPage);

	const reportWeapon = (mapIndex: number) =>
		callMutationAnswer(
			() =>
				mutations.reportWeapon({ ...pageMatch(), mapIndex, weaponSplId: 40 }),
			{ user: "admin" },
		);

	test("saves a weapon for the maps of the set only", async () => {
		const match = await TournamentMatchRepository.findMatchById(page.matchId);
		const mapCount = match!.roundMaps.count;

		await reportWeapon(mapCount - 1);
		assertResponseErrored(await reportWeapon(mapCount), "Map out of range");

		expect(
			await ReportedWeaponRepository.findByTournamentMatchId(page.matchId),
		).toEqual([expect.objectContaining({ mapIndex: mapCount - 1 })]);
	});
});

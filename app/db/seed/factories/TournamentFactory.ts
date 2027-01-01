import { addMinutes } from "date-fns";
import { sql } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { CastAccount, TournamentSettings } from "~/db/tables-json";
import * as CalendarRepository from "~/features/calendar/CalendarRepository.server";
import type { StreamPlatform } from "~/features/live-streams/live-streams-constants";
import * as Standings from "~/features/tournament/core/Standings";
import type { TournamentTierNumber } from "~/features/tournament/core/tiering";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import * as BracketRepository from "~/features/tournament-bracket/BracketRepository.server";
import * as Engine from "~/features/tournament-bracket/core/engine";
import { executeBracketOperation } from "~/features/tournament-bracket/core/executeBracketOperation.server";
import { finalizeTournament } from "~/features/tournament-bracket/core/finalizeTournament.server";
import {
	clearTournamentDataCache,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import { resolveMatchMapList } from "~/features/tournament-match/core/mapList.server";
import { reportScore } from "~/features/tournament-match/core/reportScore.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import type { StreamQueuePair } from "~/features/tournament-stream-queue/core/StreamQueue";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import * as TournamentStreamQueueRepository from "~/features/tournament-stream-queue/TournamentStreamQueueRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { actAs } from "../core/actAs";
import { backdate } from "../core/backdate";
import { defineFactory } from "../core/defineFactory";
import { eventDefaults } from "./CalendarEventFactory";
import * as TournamentBroadcastFactory from "./TournamentBroadcastFactory";
import * as TournamentMatchScheduleFactory from "./TournamentMatchScheduleFactory";
import * as TournamentTeamFactory from "./TournamentTeamFactory";

const SINGLE_ELIMINATION: TournamentSettings["bracketProgression"] = [
	{
		name: "Bracket",
		type: "single_elimination",
		requiresCheckIn: false,
		settings: {
			skippedRounds: ["THIRD_PLACE_MATCH"],
		},
	},
];

/** Default maps of every round the factory starts; a bracket can't be created without a map list. */
const ROUND_MAPS = {
	count: 3,
	type: "BEST_OF",
	list: ([1, 2, 3] as const).map((stageId) => ({
		mode: "SZ" as const,
		stageId,
	})),
} satisfies RoundMaps;

/** How long a backdated game is assumed to take. */
const MINUTES_PER_GAME = 8;

/** The maps every round of a factory-started bracket is played on. */
export type RoundMaps = Omit<Engine.RoundMapsInput, "roundId" | "isPlayableAt">;

/** The wrapping calendar event is not the caller's to choose, so it is not an argument. */
type InsertArgs = Omit<
	Parameters<typeof CalendarRepository.insert>[0],
	"isFullTournament"
>;

type Options = {
	/** Confirmed tier, as starting the first bracket computes one. */
	tier?: TournamentTierNumber;
	/** Confirmed tier per starting bracket, for a league whose divisions are tiered apart. */
	tiers?: Record<number, TournamentTierNumber>;
	/** Marks the tournament a league. Leagues have no creation UI, the flag is set straight in the db. */
	isLeague?: boolean;
	/** Set like the admin stream page does. */
	castAccounts?: CastAccount[];
	/** Set like the admin brackets page does. */
	bracketOrder?: number[];
};

/** The maps of each round the factory starts, or one list every round shares; `isPlayableAt` is when a league round opens. */
type StartBracketArgs = {
	bracketIdx?: number;
	maps?: RoundMaps | ((round: { number: number }) => RoundMaps);
	isPlayableAt?: (roundNumber: number) => number | null;
	/** Leagues: the bracket is played in real time, its sets are not scheduled. */
	isRealtime?: boolean;
};

/** Which of the playable matches to play; every one of them by default. */
type PlayMatchesFilter = {
	roundNumbers?: number[];
	matchIds?: number[];
	/** Stop after this many maps, leaving unfinished sets in progress. */
	mapCount?: number;
	/** Teams that win the match they are in whichever side they are on, instead of its first team. */
	winnerTeamIds?: number[];
	/** Side that wins every set not won by one of `winnerTeamIds`, `opponent1` unless given. */
	winner?: "opponent1" | "opponent2";
};

/** Bracket idx(s) in the progression, or `"all"` = every bracket then finalize. */
type PlayedBrackets = number | number[] | "all";

/** Creates the wrapping `CalendarEvent` too and returns both ids. Single elimination unless `bracketProgression` says otherwise. */
export const { create } = defineFactory({
	defaults: () => ({
		...eventDefaults(),
		mapPickingStyle: "TO" as const,
		bracketProgression: SINGLE_ELIMINATION,
	}),
	insert: async (args: InsertArgs) => {
		const { eventId, tournamentId } = await CalendarRepository.insert({
			...args,
			isFullTournament: true,
		});

		invariant(tournamentId, "Expected the tournament to be created");

		return { id: tournamentId, eventId };
	},
	applyOptions: async (
		tournament,
		{ tier, tiers, isLeague, castAccounts, bracketOrder }: Options,
	) => {
		if (isLeague) {
			await db
				.updateTable("Tournament")
				.set({
					settings: sql<TournamentSettings>`json_set(settings, '$.isLeague', json('true'))`,
				})
				.where("id", "=", tournament.id)
				.execute();
		}

		if (castAccounts) {
			await TournamentRepository.updateCastAccounts({
				tournamentId: tournament.id,
				castAccounts,
			});
		}

		if (bracketOrder) {
			await TournamentRepository.updateBracketOrder({
				tournamentId: tournament.id,
				bracketOrder,
			});
		}

		const tierByBracketIdx = { ...(tier ? { 0: tier } : {}), ...tiers };
		for (const [bracketIdx, divisionTier] of Object.entries(tierByBracketIdx)) {
			await TournamentRepository.upsertDivisionTier({
				tournamentId: tournament.id,
				bracketIdx: Number(bracketIdx),
				tier: divisionTier,
			});
		}
	},
});

/**
 * Each `teamRosters` entry registers (owned by its first user) and checks in; the brackets `playedOut`
 * names (default: the first) are played out off that seeding. Returns the teams and matches played.
 */
export async function createPlayed(
	overrides: Parameters<typeof create>[0],
	{
		teamRosters,
		playedOut = 0,
		maps,
		...options
	}: Options & {
		teamRosters: number[][];
		playedOut?: PlayedBrackets;
		maps?: RoundMaps;
	},
) {
	const tournament = await create(overrides, options);

	const teams: Awaited<ReturnType<typeof TournamentTeamFactory.create>>[] = [];
	for (const memberUserIds of teamRosters) {
		teams.push(
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds },
				{ isCheckedIn: true },
			),
		);
	}

	const matches = await playOut(tournament.id, playedOut, { maps });

	return { ...tournament, teams, matches };
}

/**
 * Starts and plays every match of each bracket in order. `"all"` also finalizes like the organizer's
 * button does (results, badges, skills, leaderboard). Returns the matches in play order.
 */
export async function playOut(
	tournamentId: number,
	brackets: PlayedBrackets = 0,
	{ maps }: { maps?: RoundMaps } = {},
): Promise<PlayedMatch[]> {
	const tournament = await tournamentFromDB(tournamentId);
	const bracketIdxs =
		brackets === "all"
			? tournament.ctx.settings.bracketProgression.map((_, idx) => idx)
			: [brackets].flat();

	const matches: PlayedMatch[] = [];
	for (const bracketIdx of bracketIdxs) {
		await startBracket(tournamentId, { bracketIdx, maps });

		let progressed = true;
		while (progressed) {
			const playedThisPass = await playMatches(tournamentId);
			matches.push(...playedThisPass);

			progressed =
				playedThisPass.length > 0 ||
				(await generateNextSwissRound(tournamentId, bracketIdx));
		}
	}

	if (brackets === "all") {
		await finalize(tournamentId);
	}

	return matches;
}

/** Saves maps prepared for a bracket that has not started yet, as the organizer does from its preview. */
export function prepareMaps({
	authorId,
	...args
}: Parameters<typeof TournamentRepository.upsertPreparedMaps>[0] & {
	authorId: number;
}) {
	return actAs(authorId, () => TournamentRepository.upsertPreparedMaps(args));
}

/**
 * Starts a bracket seeded by the teams in it, every round on `maps` (default SZ Bo3). Later brackets
 * are started by calling again once their source matches are played. Returns the matches created.
 */
export async function startBracket(
	tournamentId: number,
	{
		bracketIdx = 0,
		maps = ROUND_MAPS,
		isPlayableAt,
		isRealtime = false,
	}: StartBracketArgs = {},
) {
	const tournament = await tournamentFromDB(tournamentId);

	const bracket = tournament.bracketByIdx(bracketIdx);
	invariant(bracket, `Tournament has no bracket at index ${bracketIdx}`);

	const seeding = bracket.previewSeeding;
	invariant(seeding?.length, `Bracket at index ${bracketIdx} has no teams`);

	const createInput: Engine.CreateBracketInput = {
		type: bracket.type,
		seeding,
		settings: bracket.settings,
		independentRounds: tournament.isLeague && !isRealtime,
		isRealtime,
	};

	await BracketRepository.insertBracket({
		tournamentId,
		bracketIdx,
		isLan: tournament.isLan,
		name: bracket.name,
		bracket: Engine.create({
			...createInput,
			maps: roundMapsFor({
				bracket: Engine.create(createInput),
				type: bracket.type,
				maps,
				isPlayableAt,
			}),
		}),
		isLeague: tournament.isLeague,
	});

	await persistSeeds(tournament);

	clearTournamentDataCache(tournamentId);

	const started = await tournamentFromDB(tournamentId);
	const startedBracket = started.bracketByIdx(bracketIdx);
	invariant(startedBracket, `Bracket at index ${bracketIdx} was not created`);

	return startedBracket.data.match.map((match) => ({ id: match.id }));
}

/**
 * Puts a match on stream on a Twitch account's channel (or the account's on `platform`), adding the account to the
 * cast accounts (and its broadcast chat room) first like the stream page does.
 */
export async function castMatch({
	tournamentId,
	matchId,
	twitchAccount,
	platform,
}: {
	tournamentId: number;
	matchId: number;
	twitchAccount: string;
	platform?: StreamPlatform;
}) {
	const entryId = await queueMatch({
		tournamentId,
		matchId,
		twitchAccount,
		platform,
	});
	await TournamentStreamQueueRepository.putOnStreamById(entryId);

	clearTournamentDataCache(tournamentId);
}

/** Takes a match off stream and out of its queue like the match page's "Remove from queue", the channel featuring no match anymore when its queue is empty. */
export async function uncastMatch({
	tournamentId,
	matchId,
}: {
	tournamentId: number;
	matchId: number;
}) {
	const entry = (await tournamentFromDB(tournamentId)).ctx.streamQueue.find(
		(queued) => queued.matchId === matchId,
	);
	invariant(entry, `Match ${matchId} is not in a stream queue`);
	await TournamentStreamQueueRepository.deleteById(entry.id);

	clearTournamentDataCache(tournamentId);
}

/**
 * Adds a match to the end of a Twitch account's stream queue (held: its teams can't start it), adding the account to
 * the cast accounts first like the stream page does. With `queuedTeamIds` it was queued for those teams, not the ones
 * it has now (as after a reopened match changed who advanced), which flags its entry. Returns the entry's id.
 */
export async function queueMatch({
	tournamentId,
	matchId,
	twitchAccount,
	platform,
	isHeld = false,
	queuedTeamIds,
}: {
	tournamentId: number;
	matchId: number;
	twitchAccount: string;
	platform?: StreamPlatform;
	isHeld?: boolean;
	queuedTeamIds?: [number, number];
}) {
	const channel = await addCastAccount({
		tournamentId,
		twitchAccount,
		platform,
	});
	const pair = StreamQueueBoard.pairOfMatch(
		await tournamentFromDB(tournamentId),
		matchId,
	);
	const entryId = await TournamentStreamQueueRepository.insert({
		tournamentId,
		channel,
		matchId,
		pair:
			pair && queuedTeamIds
				? { ...pair, teamOneId: queuedTeamIds[0], teamTwoId: queuedTeamIds[1] }
				: pair,
		isHeld,
	});

	clearTournamentDataCache(tournamentId);

	return entryId;
}

/** Adds a match not created yet (a preview bracket's, the next swiss round's) by its pair to the end of a Twitch account's stream queue, like the stream page does. Returns the entry's id. */
export async function queuePair({
	tournamentId,
	pair,
	twitchAccount,
}: {
	tournamentId: number;
	pair: StreamQueuePair;
	twitchAccount: string;
}) {
	const channel = await addCastAccount({ tournamentId, twitchAccount });
	const entryId = await TournamentStreamQueueRepository.insert({
		tournamentId,
		channel,
		matchId: null,
		pair,
		isHeld: false,
	});

	clearTournamentDataCache(tournamentId);

	return entryId;
}

/** Bans a map of a "ban 2" set's map list (`mapListIndex` its index) like the match page's ban button, the first ban being the lower seed's. */
export async function banMap({
	matchId,
	mapListIndex,
	authorId,
}: {
	matchId: number;
	mapListIndex: number;
	authorId: number;
}) {
	const events = await TournamentRepository.findPickBanEventsByMatchId(matchId);

	await TournamentRepository.insertPickBanEvent({
		authorId,
		matchId,
		stageId: null,
		mode: null,
		mapListIndex,
		number: events.length + 1,
		type: "BAN",
	});
}

/**
 * A tournament with its first bracket started, `roundsPlayed` rounds of it played, and its first playable match cast
 * on a Twitch account whose broadcast `programUserId`'s OBS URL shows (the author's by default): a broadcast ready to
 * produce. Teams are named "Team 1", "Team 2", ... by `teamRosters` order. `isMatchCast: false` adds the cast account
 * but leaves the match to be cast, `maps` are the bracket's round maps (see {@link startBracket}). Returns the match and
 * the OBS URL's key.
 */
export async function createBroadcasting(
	overrides: Parameters<typeof create>[0],
	{
		teamRosters,
		twitchAccount,
		roundsPlayed = 0,
		isMatchCast = true,
		programUserId = overrides.authorId,
		maps,
	}: {
		teamRosters: number[][];
		twitchAccount: string;
		roundsPlayed?: number;
		isMatchCast?: boolean;
		programUserId?: number;
		maps?: RoundMaps;
	},
) {
	const tournament = await create(overrides);
	for (const [idx, memberUserIds] of teamRosters.entries()) {
		await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				team: { name: `Team ${idx + 1}`, prefersNotToHost: 0, teamId: null },
				memberUserIds,
			},
			{ isCheckedIn: true },
		);
	}
	await startBracket(tournament.id, { maps });
	for (let round = 0; round < roundsPlayed; round++) {
		await playMatches(tournament.id);
	}

	const match = await firstPlayableMatch(tournament.id);
	if (isMatchCast) {
		await castMatch({
			tournamentId: tournament.id,
			matchId: match.matchId,
			twitchAccount,
		});
	} else {
		await addCastAccount({ tournamentId: tournament.id, twitchAccount });
		clearTournamentDataCache(tournament.id);
	}
	invariant(programUserId, "Expected an authorId or a programUserId");
	const programKey = await TournamentBroadcastFactory.pointProgram({
		userId: programUserId,
		tournamentId: tournament.id,
		channel: { platform: "TWITCH", account: twitchAccount },
	});

	return { ...tournament, matchId: match.matchId, programKey };
}

/** The first match of the first bracket with both teams known and no winner yet, and its first team. */
export async function firstPlayableMatch(tournamentId: number) {
	const tournament = await tournamentFromDB(tournamentId);
	const match = tournament
		.bracketByIdx(0)
		?.data.match.find(
			(candidate) =>
				typeof candidate.opponent1?.id === "number" &&
				typeof candidate.opponent2?.id === "number" &&
				!candidate.winnerSide,
		);
	invariant(
		typeof match?.opponent1?.id === "number",
		"Started bracket has no playable match",
	);

	return { matchId: match.id, teamId: match.opponent1.id };
}

interface PlayedMatch {
	id: number;
	/** Index of the bracket the match belongs to in the progression. */
	bracketIdx: number;
	roundNumber: number;
	/** Number of the bracket group the match belongs to, e.g. its round robin pool. */
	groupNumber: number;
	winnerTeamId: number;
	loserTeamId: number;
}

/**
 * Plays every match with both teams known, the higher seed winning each map (unless `winnerTeamIds` names
 * the other team) through `reportScore` like the match page. One pass only: matches these advance teams
 * into are left for the next call.
 */
export async function playMatches(
	tournamentId: number,
	filter: PlayMatchesFilter = {},
): Promise<PlayedMatch[]> {
	const tournament = await tournamentFromDB(tournamentId);

	const played = playableMatches(tournament, filter);
	for (const match of played) {
		await setActiveRosters(tournamentId, match);
		await agreeOnTimeOfLeagueSet(tournament, match.id);
		await playOutMatch(tournamentId, match, filter.mapCount);
	}

	clearTournamentDataCache(tournamentId);

	return played;
}

/**
 * Force-ends every match with both teams known, the higher seed winning with no maps reported, like the
 * organizer's end set button. One pass only, same as {@link playMatches}.
 */
export async function endSets(tournamentId: number): Promise<PlayedMatch[]> {
	const tournament = await tournamentFromDB(tournamentId);

	const ended = playableMatches(tournament);
	for (const match of ended) {
		await executeBracketOperation({
			tournamentId,
			tournament,
			operation: (bracketData) =>
				Engine.endSet(bracketData, {
					matchId: match.id,
					winnerTeamId: match.winnerTeamId,
				}),
			endDroppedTeams: false,
		});
	}

	clearTournamentDataCache(tournamentId);

	return ended;
}

/** Next swiss round per group, like the organizer's advance button. Returns whether a round was left to generate. */
async function generateNextSwissRound(
	tournamentId: number,
	bracketIdx: number,
) {
	const tournament = await tournamentFromDB(tournamentId);

	const bracket = tournament.bracketByIdx(bracketIdx);
	if (bracket?.type !== "swiss" || bracket.preview) return false;

	let generated = false;
	for (const group of bracket.data.group) {
		const groupsMatches = bracket.data.match.filter(
			(match) => match.groupId === group.id,
		);
		const generatedRoundCount = new Set(
			groupsMatches.map((match) => match.roundId),
		).size;
		if (generatedRoundCount >= bracket.swissRoundCount) continue;

		const round = Engine.generateRound(bracket.data, {
			groupId: group.id,
			standings: bracket.standings,
			settings: bracket.settings,
		});
		if (!round.ok) continue;

		const stageId = groupsMatches[0]?.stageId;
		invariant(stageId, `Swiss group ${group.id} has no matches`);

		await BracketRepository.insertRoundMatches({
			tournamentId,
			bracketIdx,
			stageId,
			round: round.value,
			hasScheduling: bracket.hasScheduling,
			isLan: tournament.isLan,
		});
		generated = true;
	}

	if (generated) {
		clearTournamentDataCache(tournamentId);
	}

	return generated;
}

/** Without persisted seeds the shown ones are recomputed from seeding skills and drift from the started bracket. */
async function persistSeeds(
	tournament: Awaited<ReturnType<typeof tournamentFromDB>>,
) {
	const isAllSeedsPersisted = tournament.ctx.teams.every(
		(team) => typeof team.seed === "number",
	);
	if (isAllSeedsPersisted) return;

	await TournamentRepository.updateTeamSeeds({
		tournamentId: tournament.ctx.id,
		teamIds: tournament.ctx.teams.map((team) => team.id),
	});
}

function roundMapsFor({
	bracket,
	type,
	maps,
	isPlayableAt,
}: {
	bracket: Engine.BracketData;
	type: Engine.StageType;
	maps: NonNullable<StartBracketArgs["maps"]>;
	isPlayableAt: StartBracketArgs["isPlayableAt"];
}): Engine.RoundMapsInput[] {
	// round robin and swiss share one map list per round number across their groups
	const rounds =
		type === "round_robin" || type === "swiss"
			? R.uniqueBy(bracket.round, (round) => round.number)
			: bracket.round;

	return rounds.map((round) => ({
		roundId: round.id,
		...(typeof maps === "function" ? maps(round) : maps),
		isPlayableAt: isPlayableAt?.(round.number) ?? null,
	}));
}

function playableMatches(
	tournament: Awaited<ReturnType<typeof tournamentFromDB>>,
	filter: PlayMatchesFilter = {},
): PlayedMatch[] {
	return tournament.brackets.flatMap((bracket, bracketIdx) => {
		if (bracket.preview) return [];

		const groupNumbers = new Map(
			bracket.data.group.map((group) => [group.id, group.number]),
		);
		const roundNumbers = new Map(
			bracket.data.round.map((round) => [round.id, round.number]),
		);

		return bracket.data.match
			.filter((match) => bracket.matchStatus(match.id) === "STARTED")
			.filter((match) => !filter.matchIds || filter.matchIds.includes(match.id))
			.filter(
				(match) =>
					!filter.roundNumbers ||
					filter.roundNumbers.includes(roundNumbers.get(match.roundId)!),
			)
			.flatMap((match) => {
				const firstTeamId = match.opponent1?.id;
				const secondTeamId = match.opponent2?.id;
				if (!firstTeamId || !secondTeamId) return [];

				const secondTeamWins =
					filter.winnerTeamIds?.includes(secondTeamId) ||
					(filter.winner === "opponent2" &&
						!filter.winnerTeamIds?.includes(firstTeamId));

				return [
					{
						id: match.id,
						bracketIdx,
						roundNumber: roundNumbers.get(match.roundId)!,
						groupNumber: groupNumbers.get(match.groupId)!,
						winnerTeamId: secondTeamWins ? secondTeamId : firstTeamId,
						loserTeamId: secondTeamWins ? firstTeamId : secondTeamId,
					},
				];
			});
	});
}

/** Moves a played match into the past: its start, its agreed time if it is a league set, and every reported game, a few minutes apart. */
export async function backdateMatch({
	matchId,
	playedAt,
}: {
	matchId: number;
	playedAt: Date;
}) {
	const match = await findMatch(matchId);
	await backdate("TournamentMatch", matchId, {
		startedAt: playedAt,
		scheduledAt: match.scheduledAt === null ? undefined : playedAt,
	});

	const results = await TournamentMatchRepository.findResultsByMatchId(matchId);
	for (const [index, result] of results.entries()) {
		await backdate("TournamentMatchGameResult", result.id, {
			createdAt: addMinutes(playedAt, (index + 1) * MINUTES_PER_GAME),
		});
	}
}

async function setActiveRosters(tournamentId: number, match: PlayedMatch) {
	const tournament = await tournamentFromDB(tournamentId);

	for (const teamId of [match.winnerTeamId, match.loserTeamId]) {
		const team = tournament.teamById(teamId);
		invariant(team, `Team ${teamId} is not in the tournament`);
		invariant(
			team.memberUserIds.length >= tournament.minMembersPerTeam,
			`Team ${teamId} has too few members to play a match`,
		);

		// a team without subs plays with everybody it has, so it is never asked
		if (team.memberUserIds.length === tournament.minMembersPerTeam) continue;

		await TournamentTeamRepository.setActiveRoster({
			teamId,
			activeRosterUserIds: team.memberUserIds.slice(
				0,
				tournament.minMembersPerTeam,
			),
		});
	}
}

/** A league set is only played once its teams agree on a time, so an unscheduled one gets *now*. */
async function agreeOnTimeOfLeagueSet(
	tournament: Awaited<ReturnType<typeof tournamentFromDB>>,
	matchId: number,
) {
	if (!tournament.matchHasScheduling(matchId)) return;

	const match = await findMatch(matchId);
	if (match.scheduledAt !== null) return;

	await TournamentMatchScheduleFactory.schedule({
		matchId,
		scheduledAt: databaseTimestampNow(),
	});
}

async function playOutMatch(
	tournamentId: number,
	match: PlayedMatch,
	mapCount = Number.POSITIVE_INFINITY,
) {
	let position = 0;
	let setOver = false;

	while (!setOver && position < mapCount) {
		// rehydrated per map, the previous report having moved the score on
		const tournament = await tournamentFromDB(tournamentId);
		const matchRow = await findMatch(match.id);

		const reported = await reportScore({
			match: matchRow,
			tournament,
			mapList: await resolveMatchMapList({ match: matchRow, tournament }),
			user: { id: tournament.ctx.author.id },
			position,
			winnerTeamId: match.winnerTeamId,
			// brackets that count knockouts refuse a report without one
			ko: false,
		});
		invariant(
			reported,
			`Map ${position} of match ${match.id} was already reported`,
		);

		setOver = reported.setOver;
		position++;
	}
}

/** Finalizes a fully played tournament like the organizer's button does, the winners getting its badge prizes and trophy. */
export async function finalize(tournamentId: number) {
	const tournament = await tournamentFromDB(tournamentId);

	const event = await CalendarRepository.findById(tournament.ctx.eventId, {
		includeBadgePrizes: true,
		includeTrophy: true,
	});
	const winners = winningTeams(tournament);

	await finalizeTournament({
		tournament,
		badgeReceivers: event?.badgePrizes?.length
			? event.badgePrizes.flatMap((badge) =>
					winners.map((winner) => ({
						badgeId: badge.id,
						tournamentTeamId: winner.team.id,
						userIds: winner.team.memberUserIds,
					})),
				)
			: undefined,
		trophyReceiver: event?.trophy
			? {
					trophyId: event.trophy.id,
					userIds: winners.flatMap((winner) => winner.team.memberUserIds),
				}
			: undefined,
	});
}

/** Who the organizer typically assigns the prizes to: every 1st place team. */
function winningTeams(
	tournament: Awaited<ReturnType<typeof tournamentFromDB>>,
) {
	const winners = Standings.winners(Standings.tournamentStandings(tournament));
	invariant(winners.length > 0, "Tournament to award prizes for has no winner");

	return winners;
}

async function findMatch(matchId: number) {
	const match = await TournamentMatchRepository.findMatchById(matchId);
	invariant(match, `Match ${matchId} not found`);

	return match;
}

/** Adds a Twitch account to the tournament's cast accounts (unless already one) with its broadcast chat room, as the stream page does. Doesn't clear the tournament data cache. */
export async function addCastAccount({
	tournamentId,
	twitchAccount,
	platform = "TWITCH",
}: {
	tournamentId: number;
	twitchAccount: string;
	platform?: StreamPlatform;
}) {
	const tournament = await TournamentRepository.findById(tournamentId);
	invariant(tournament, `Tournament ${tournamentId} not found`);

	const castAccount = { platform, account: twitchAccount };
	const castAccounts = tournament.castAccounts ?? [];

	if (
		!castAccounts.some(
			(existing) =>
				existing.platform === castAccount.platform &&
				existing.account === castAccount.account,
		)
	) {
		await TournamentRepository.updateCastAccounts({
			tournamentId,
			castAccounts: [...castAccounts, { ...castAccount, name: twitchAccount }],
		});
	}
	await TournamentBroadcastFactory.create({
		tournamentId,
		channel: castAccount,
	});

	return castAccount;
}

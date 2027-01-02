import * as R from "remeda";
import type { TournamentRoundMaps } from "~/db/tables-json";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type {
	BracketData,
	GroupData,
	MatchData,
	ParticipantResult,
	RoundData,
	RoundSection,
	StageData,
} from "~/features/tournament-bracket/core/engine/types";
import { databaseTimestampToInstant } from "~/utils/dates";
import type * as Progression from "../Progression";
import { Tournament } from "../Tournament";
import type { TournamentData } from "../Tournament.server";

export const tournamentCtxTeam = (
	teamId: number,
	partial?: Partial<TournamentData["ctx"]["teams"][0]>,
): TournamentData["ctx"]["teams"][0] => {
	return {
		checkIns: checkedInTo(),
		createdAt: databaseTimestampToInstant(0),
		id: teamId,
		avgSeedingSkillOrdinal: null,
		startingBracketIdx: null,
		abDivision: null,
		hasMapPool: false,
		memberUserIds: [],
		ownerUserId: null,
		activeRosterUserIds: [],
		logoUrl: null,
		name: `Team ${teamId}`,
		prefersNotToHost: 0,
		droppedOut: 0,
		seed: teamId + 1,
		...partial,
	};
};

/** Check-ins to the tournament and to each given bracket. */
export function checkedInTo(...bracketIdxs: number[]) {
	return [null, ...bracketIdxs].map((bracketIdx) => ({
		checkedInAt: databaseTimestampToInstant(1705858841),
		bracketIdx,
		isCheckOut: 0 as const,
	}));
}

const nTeams = (n: number, startingId: number) => {
	const teams: TournamentData["ctx"]["teams"] = [];
	for (let i = 0; i < n; i++) {
		teams.push(tournamentCtxTeam(i + 1, tournamentCtxTeam(i + startingId)));
	}
	return teams;
};

export const testTournament = (
	args: Parameters<typeof testTournamentData>[0],
) => new Tournament(testTournamentData(args));

export const testTournamentData = ({
	data = {
		match: [],
		group: [],
		round: [],
		stage: [],
	},
	ctx,
}: {
	data?: BracketData;
	ctx?: Partial<TournamentData["ctx"]>;
}): TournamentData => {
	const participant = R.pipe(
		data.match,
		R.flatMap((m) => [m.opponent1?.id, m.opponent2?.id]),
		R.filter(R.isTruthy),
		R.unique<number[]>,
	);

	const tournamentCtx: TournamentData["ctx"] = {
		eventId: 1,
		id: 1,
		tags: null,
		organization: null,
		tier: null,
		tentativeTier: null,
		hasRules: false,
		logoUrl: "/test.avif",
		discordUrl: null,
		startsAt: Temporal.Instant.from("2024-01-21T17:40:42Z"),
		isFinalized: 0,
		name: "test",
		castAccounts: [],
		bracketProgressionOverrides: [],
		staff: [],
		toSetMapPool: [],
		venue: null,
		latestTeamIdByDuplicatedUserId: {},
		mapPickingStyle: "AUTO",
		settings: {
			teamPick: { modes: [{ mode: "SZ", count: 6 }], pool: "SENDOUQ" },
			bracketProgression: [
				{
					name: "Main Bracket",
					type: "double_elimination",
					requiresCheckIn: false,
					settings: {},
				},
			],
		},
		streamQueue: [],
		permissions: {
			ADMIN: [1],
			ORGANIZE: [1],
			MANAGE_MATCHES: [1],
			REPORT_SCORES: [1],
			EDIT_EVENT_INFO: [1],
			EDIT_IN_GAME_NAMES: [],
		},
		teams: nTeams(participant.length, Math.min(...participant)),
		author: {
			customUrl: null,
			avatar: null,
			username: "test",
			pronouns: null,
			id: 1,
		},
		...ctx,
	};

	return {
		// engine created data has no stage names, the database assigns them from the bracket progression
		data: {
			...data,
			stage: data.stage.map((stage, stageIdx) => ({
				...stage,
				name:
					stage.name ??
					tournamentCtx.settings.bracketProgression[stageIdx]?.name,
			})),
		},
		ctx: tournamentCtx,
		participatedUsers: [],
		streams: [],
		divisionTiers: [],
	};
};

/** A started swiss tournament of two teams with their first match ongoing, optionally held in a stream queue or at a LAN. */
export const runningTournamentWithMatch = ({
	tournamentId,
	teamOneUserIds,
	teamTwoUserIds,
	isLeague,
	holdFirstMatchForCast,
	isLan,
}: {
	tournamentId: number;
	teamOneUserIds: number[];
	teamTwoUserIds: number[];
	isLeague?: boolean;
	holdFirstMatchForCast?: boolean;
	isLan?: boolean;
}) => {
	const data = Engine.create({
		type: "swiss",
		seeding: [1, 2],
		settings: {},
	});

	return testTournament({
		data,
		ctx: {
			id: tournamentId,
			settings: {
				bracketProgression: progressions.swissOneGroup,
				isLeague,
			},
			streamQueue: holdFirstMatchForCast
				? [
						{
							id: 1,
							platform: "TWITCH",
							account: "test",
							matchId: data.match[0].id,
							bracketIdx: null,
							roundNumber: null,
							teamOneId: null,
							teamTwoId: null,
							isHeld: true,
							isOnStream: false,
							status: "HELD",
						},
					]
				: [],
			venue: isLan
				? {
						name: "Austin Convention Center",
						address:
							"500 East Cesar Chavez Street, 78701 Austin, Texas, United States",
						city: "Austin",
						countryCode: "US",
						latitude: 30.2635,
						longitude: -97.7396,
						timezone: "America/Chicago",
					}
				: null,
			teams: [
				tournamentCtxTeam(1, { memberUserIds: teamOneUserIds }),
				tournamentCtxTeam(2, { memberUserIds: teamTwoUserIds }),
			],
		},
	});
};

/** Combines brackets into one tournament's data, offsetting local ids the way the database does on adding a stage. */
export const mergeStages = (...brackets: BracketData[]): BracketData => {
	const merged: BracketData = { stage: [], group: [], round: [], match: [] };

	for (const bracket of brackets) {
		const offsets = {
			stage: merged.stage.length,
			group: merged.group.length,
			round: merged.round.length,
			match: merged.match.length,
		};

		merged.stage.push(
			...bracket.stage.map((stage) => ({
				...stage,
				id: stage.id + offsets.stage,
				number: offsets.stage + 1,
			})),
		);
		merged.group.push(
			...bracket.group.map((group) => ({
				...group,
				id: group.id + offsets.group,
				stageId: group.stageId + offsets.stage,
			})),
		);
		merged.round.push(
			...bracket.round.map((round) => ({
				...round,
				id: round.id + offsets.round,
				stageId: round.stageId + offsets.stage,
				groupId: round.groupId + offsets.group,
			})),
		);
		merged.match.push(
			...bracket.match.map((match) => ({
				...match,
				id: match.id + offsets.match,
				stageId: match.stageId + offsets.stage,
				groupId: match.groupId + offsets.group,
				roundId: match.roundId + offsets.round,
			})),
		);
	}

	return merged;
};

/** `null` = BYE, `"TBD"` = not yet determined, a tuple carries the seed position the slot was filled from. */
type CompactOpponent =
	| number
	| [teamId: number | null, position: number]
	| "TBD"
	| null;

type CompactMatch = [
	id: number,
	opponent1: CompactOpponent,
	opponent2: CompactOpponent,
	score1?: number,
	score2?: number,
];

type CompactRound = [
	id: number,
	groupId: number,
	number: number,
	section: RoundSection | null,
	maps?: TournamentRoundMaps | null,
];

interface CompactBracketData {
	stage: StageData[];
	group: GroupData[];
	round: CompactRound[];
	/** Matches keyed by round id, numbered in the order listed. */
	match: Record<number, CompactMatch[]>;
}

/** Expands the one row per round/match mock format into bracket data, deriving the winner from the scores. */
export const expandBracketData = ({
	stage,
	group,
	round,
	match,
}: CompactBracketData): BracketData => {
	const stageIdByGroupId = new Map(group.map((g) => [g.id, g.stageId]));
	const rounds: RoundData[] = round.map(
		([id, groupId, number, section, ...maps]) => ({
			id,
			groupId,
			stageId: stageIdByGroupId.get(groupId)!,
			number,
			section,
			...(maps.length > 0 ? { maps: maps[0] } : {}),
		}),
	);
	const roundById = new Map(rounds.map((r) => [r.id, r]));

	const matches = Object.entries(match).flatMap(([roundId, rows]) => {
		const matchRound = roundById.get(Number(roundId))!;

		return rows.map(
			([id, opponent1, opponent2, score1, score2], idx): MatchData => ({
				id,
				stageId: matchRound.stageId,
				groupId: matchRound.groupId,
				roundId: matchRound.id,
				number: idx + 1,
				opponent1: expandOpponent(opponent1, score1),
				opponent2: expandOpponent(opponent2, score2),
				winnerSide:
					score1 === undefined || score2 === undefined
						? null
						: score1 > score2
							? "opponent1"
							: "opponent2",
			}),
		);
	});

	return {
		stage,
		group,
		round: rounds,
		match: R.sortBy(matches, (m) => m.id),
	};
};

function expandOpponent(
	opponent: CompactOpponent,
	score: number | undefined,
): ParticipantResult | null {
	if (opponent === null) return null;

	const result: ParticipantResult =
		opponent === "TBD"
			? { id: null }
			: typeof opponent === "number"
				? { id: opponent }
				: { id: opponent[0], position: opponent[1] };
	if (score !== undefined) result.score = score;

	return result;
}

export const roundMaps = {
	playAll3: { count: 3, type: "PLAY_ALL" },
	bestOf3: { count: 3, type: "BEST_OF" },
	bestOf3Counterpick: { count: 3, type: "BEST_OF", pickBan: "COUNTERPICK" },
	bestOf5Counterpick: { count: 5, type: "BEST_OF", pickBan: "COUNTERPICK" },
	bestOf9: { count: 9, type: "BEST_OF" },
} satisfies Record<string, TournamentRoundMaps>;

const DEFAULT_PROGRESSION_ARGS = {
	requiresCheckIn: false,
	settings: {},
	name: "Main Bracket",
};

export const progressions = {
	singleElimination: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
		},
	],
	roundRobinToSingleElimination: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "B1",
			sources: [
				{
					bracketIdx: 0,
					placements: [1, 2],
				},
			],
		},
	],
	lowInk: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "swiss",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			name: "B1",
			type: "double_elimination",
			sources: [
				{
					bracketIdx: 0,
					placements: [3, 4],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			name: "B2",
			type: "round_robin",
			sources: [
				{
					bracketIdx: 0,
					placements: [1, 2],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			name: "B3",
			type: "double_elimination",
			sources: [
				{
					bracketIdx: 2,
					placements: [1, 2],
				},
			],
		},
	],
	manyStartBrackets: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
			name: "B1",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "B2",
			sources: [
				{
					bracketIdx: 0,
					placements: [1, 2],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "B3",
			sources: [
				{
					bracketIdx: 1,
					placements: [1, 2],
				},
			],
		},
	],
	league: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
			name: "Division 1",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Division 1 Playoffs",
			sources: [
				{
					bracketIdx: 0,
					placements: [1, 2],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
			name: "Division 2",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Division 2 Playoffs",
			sources: [
				{
					bracketIdx: 2,
					placements: [1, 2],
				},
			],
		},
	],
	swissOneGroup: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "swiss",
			settings: {
				groupCount: 1,
			},
		},
	],
	swissEarlyAdvance: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "swiss",
			settings: {
				advanceThreshold: 3,
			},
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "B1",
			sources: [
				{
					bracketIdx: 0,
					placements: [],
				},
			],
		},
	],
	doubleEliminationWithUnderground: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "double_elimination",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "double_elimination",
			name: "Underground",
			sources: [
				{
					bracketIdx: 0,
					placements: [-1, -2],
				},
			],
		},
	],
	singleEliminationWithUnderground: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Underground",
			sources: [
				{
					bracketIdx: 0,
					placements: [-1],
				},
			],
		},
	],
	multiSourceTopCut: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Redemption",
			sources: [
				{
					bracketIdx: 0,
					placements: [3, 4],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Top Cut",
			sources: [
				{
					bracketIdx: 1,
					placements: [1, 2],
				},
				{
					bracketIdx: 0,
					placements: [1, 2],
				},
			],
		},
	],
	multiSourceTopCutWithConsolation: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Redemption",
			sources: [
				{
					bracketIdx: 0,
					placements: [3, 4],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Top Cut",
			sources: [
				{
					bracketIdx: 1,
					placements: [1, 2],
				},
				{
					bracketIdx: 0,
					placements: [1, 2],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Consolation",
			sources: [
				{
					bracketIdx: 0,
					placements: [5, 6, 7, 8],
				},
			],
		},
	],
	poolsToBracketsViaIntermediateBrackets: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
			name: "Day 1 Pools",
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Redemption",
			sources: [
				{
					bracketIdx: 0,
					placements: [2, 3, 4],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Alpha",
			sources: [
				{
					bracketIdx: 0,
					placements: [1],
				},
				{
					bracketIdx: 1,
					placements: [1, 2, 3, 4, 5, 6, 7, 8],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Beta",
			sources: [
				{
					bracketIdx: 1,
					placements: [9, 10, 11, 12],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Gamma",
			sources: [
				{
					bracketIdx: 0,
					placements: [5, 6],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Delta",
			sources: [
				{
					bracketIdx: 0,
					placements: [7, 8],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "round_robin",
			name: "Epsilon Seeding",
			sources: [
				{
					bracketIdx: 0,
					placements: [9, 10, 11],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Epsilon",
			sources: [
				{
					bracketIdx: 6,
					placements: [1, 2, 3, 4],
				},
			],
		},
	],
	swissToTwoSingleEliminationsWithUnderground: [
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "swiss",
			settings: {
				groupCount: 1,
			},
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Alpha",
			sources: [
				{
					bracketIdx: 0,
					placements: [1, 2, 3, 4, 5, 6, 7, 8],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Beta",
			sources: [
				{
					bracketIdx: 0,
					placements: [9, 10, 11, 12, 13, 14, 15, 16],
				},
			],
		},
		{
			...DEFAULT_PROGRESSION_ARGS,
			type: "single_elimination",
			name: "Alpha UG",
			sources: [
				{
					bracketIdx: 1,
					placements: [-1],
				},
			],
		},
	],
} satisfies Record<string, Progression.ParsedBracket[]>;

import { addHours, addMinutes, subMinutes } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import type { TournamentSettings } from "~/db/tables-json";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import type { TournamentTierNumber } from "~/features/tournament/core/tiering";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import type { Factories } from "./factories";

export const ROSTER_SIZE = 4;

type BracketProgression = TournamentSettings["bracketProgression"];

export const DOUBLE_ELIMINATION: BracketProgression = [
	{
		type: "double_elimination",
		name: "Main bracket",
		requiresCheckIn: false,
		settings: {},
	},
];

/* Single group of 4 teams plays: R1 = matches 1 (team 1 vs. 4) & 2 (team 3 vs. 2),
 * R2 = matches 3 (team 2 vs. 4) & 4 (team 1 vs. 3), R3 = matches 5 & 6 (team 2 vs. 1). */
export const ROUND_ROBIN: BracketProgression = [
	{
		type: "round_robin",
		name: "Groups stage",
		requiresCheckIn: false,
		settings: {},
	},
];

export const RR_TO_SE: BracketProgression = [
	{
		type: "round_robin",
		name: "Groups stage",
		requiresCheckIn: false,
		settings: {},
	},
	{
		type: "single_elimination",
		name: "Final stage",
		requiresCheckIn: false,
		settings: {},
		sources: [{ bracketIdx: 0, placements: [1, 2] }],
	},
];

/** With 16 teams: 4 round robin groups of 4 where every team advances to a 16 team
 * single elimination — the format shape of GitHub issue #2607. */
export const RR_TOP_4_TO_SE: BracketProgression = [
	{
		type: "round_robin",
		name: "Groups stage",
		requiresCheckIn: false,
		settings: {},
	},
	{
		type: "single_elimination",
		name: "Final stage",
		requiresCheckIn: false,
		settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
		sources: [{ bracketIdx: 0, placements: [1, 2, 3, 4] }],
	},
];

export const RR_TO_SE_WITH_UNDERGROUND: BracketProgression = [
	...RR_TO_SE,
	{
		type: "single_elimination",
		name: "Underground bracket",
		requiresCheckIn: true,
		settings: {},
		sources: [{ bracketIdx: 0, placements: [3, 4] }],
	},
];

/** With 16 teams: double elimination pools of 8 ending once each has 1 unbeaten and 3 one loss teams.
 * The unbeaten teams make the top cut, the one loss teams play a double elimination redemption of two groups
 * of 3 without grand finals, whose unbeaten teams make the top cut too. */
export const DE_GROUPS_TO_REDEMPTION_AND_TOP_CUT: BracketProgression = [
	{
		type: "double_elimination",
		name: "Main",
		requiresCheckIn: false,
		settings: {
			groupCount: 2,
			skippedRounds: ["LB_SEMIS", "LB_FINALS", "GRAND_FINALS", "BRACKET_RESET"],
		},
	},
	{
		type: "double_elimination",
		name: "Redemption",
		requiresCheckIn: false,
		settings: {
			groupCount: 2,
			skippedRounds: ["GRAND_FINALS", "BRACKET_RESET"],
		},
		sources: [{ bracketIdx: 0, placements: [2, 3] }],
	},
	{
		type: "double_elimination",
		name: "Top Cut",
		requiresCheckIn: false,
		settings: {},
		sources: [
			{ bracketIdx: 0, placements: [1] },
			{ bracketIdx: 1, placements: [1] },
		],
	},
];

/** Single elimination without its finals: both semifinal winners share 1st place. */
export const SE_WITHOUT_FINALS: BracketProgression = [
	{
		type: "single_elimination",
		name: "Main bracket",
		requiresCheckIn: false,
		settings: { skippedRounds: ["FINALS", "THIRD_PLACE_MATCH"] },
	},
];

export const SOS_BRACKETS: BracketProgression = [
	{
		type: "round_robin",
		name: "Groups stage",
		requiresCheckIn: false,
		settings: {},
	},
	{
		type: "single_elimination",
		name: "Great White",
		requiresCheckIn: false,
		settings: {},
		sources: [{ bracketIdx: 0, placements: [1] }],
	},
	{
		type: "single_elimination",
		name: "Hammerhead",
		requiresCheckIn: false,
		settings: {},
		sources: [{ bracketIdx: 0, placements: [2] }],
	},
	{
		type: "single_elimination",
		name: "Mako",
		requiresCheckIn: false,
		settings: {},
		sources: [{ bracketIdx: 0, placements: [3] }],
	},
	{
		type: "single_elimination",
		name: "Lantern",
		requiresCheckIn: false,
		settings: {},
		sources: [{ bracketIdx: 0, placements: [4] }],
	},
];

/** Two independent single elimination brackets, teams split between them on the seeds page. */
export const TWO_STARTING_BRACKETS: BracketProgression = [
	{
		type: "single_elimination",
		name: "Division 1",
		requiresCheckIn: false,
		settings: {},
	},
	{
		type: "single_elimination",
		name: "Division 2",
		requiresCheckIn: false,
		settings: {},
	},
];

export const SWISS_TO_TOP_CUT: BracketProgression = [
	{
		type: "swiss",
		name: "Swiss",
		requiresCheckIn: false,
		settings: { groupCount: 2, roundCount: 4 },
	},
	{
		type: "single_elimination",
		name: "Top Cut",
		requiresCheckIn: false,
		settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
		sources: [{ bracketIdx: 0, placements: [1, 2, 3, 4] }],
	},
];

export const SWISS_ONLY: BracketProgression = [
	{
		type: "swiss",
		name: "Swiss",
		requiresCheckIn: false,
		settings: { groupCount: 1, roundCount: 3 },
	},
];

/** Teams advance at 2 wins and are eliminated at 4 losses (roundCount - advanceThreshold + 1). */
export const SWISS_EARLY_ADVANCE_TO_TOP_CUT: BracketProgression = [
	{
		type: "swiss",
		name: "Swiss",
		requiresCheckIn: false,
		settings: { groupCount: 1, roundCount: 5, advanceThreshold: 2 },
	},
	{
		type: "single_elimination",
		name: "Top Cut",
		requiresCheckIn: false,
		settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
		sources: [{ bracketIdx: 0, placements: [] }],
	},
];

export const TO_MAP_POOL = ([1, 2, 3, 4, 6, 7, 8, 10] as StageId[]).flatMap(
	(stageId) =>
		(["SZ", "TC", "RM", "CB"] as ModeShort[]).map((mode) => ({
			mode,
			stageId,
		})),
);

export type TeamSeed = {
	/** "Team N" by seeding order unless given. */
	name?: string;
	/** Users put on the roster ahead of freshly created filler users. */
	members?: number[];
	rosterSize?: number;
	isCheckedIn?: boolean;
	startingBracketIdx?: number;
};

/** `count` checked in teams with full rosters of fresh users. */
export function teamSeeds(count: number): TeamSeed[] {
	return Array.from({ length: count }, () => ({}));
}

/** Registers a team per seed, named by seeding order ("Team 1", "Team 2", ...) unless the seed names it. */
export async function createTeams(
	factories: Factories,
	tournamentId: number,
	seeds: TeamSeed[],
) {
	const teams: Awaited<
		ReturnType<typeof factories.TournamentTeamFactory.create>
	>[] = [];
	for (const [i, seed] of seeds.entries()) {
		const presetMembers = seed.members ?? [];
		const rosterSize = seed.rosterSize ?? ROSTER_SIZE;
		const fillerUsers = await factories.UserFactory.createMany(
			rosterSize - presetMembers.length,
		);
		teams.push(
			await factories.TournamentTeamFactory.create(
				{
					tournamentId,
					team: pickUpTeam(seed.name ?? `Team ${i + 1}`),
					memberUserIds: [
						...presetMembers,
						...fillerUsers.map((user) => user.id),
					],
				},
				{
					isCheckedIn: seed.isCheckedIn ?? true,
					startingBracketIdx: seed.startingBracketIdx,
				},
			),
		);
	}
	return teams;
}

/** The team fields of a team registered without a sendou.ink team behind it. */
export function pickUpTeam(name: string) {
	return { name, prefersNotToHost: 0 as const, teamId: null };
}

/** Plays the given matches of a started bracket to the end, pass after pass as earlier results make the later ones playable. */
export async function playMatchesById(
	factories: Factories,
	tournamentId: number,
	matchIds: number[],
) {
	let playedCount: number;
	do {
		const played = await factories.TournamentFactory.playMatches(tournamentId, {
			matchIds,
		});
		playedCount = played.length;
	} while (playedCount > 0);
}

/** A start time in the future: brackets can't be started yet but their maps can be prepared. */
export function upcomingTournamentTimes() {
	return [dateToDatabaseTimestamp(addHours(new Date(), 2))];
}

/** A start time soon enough for the check-in to be open, the tournament not started yet. */
export function checkInOpenTournamentTimes() {
	return [dateToDatabaseTimestamp(addMinutes(new Date(), 30))];
}

/** A start time in the past: check-in is over and brackets can be started from the UI. */
export function startedTournamentTimes() {
	return [dateToDatabaseTimestamp(subMinutes(new Date(), 30))];
}

/**
 * A tournament running an unfinished match: two checked-in teams and a started bracket, which is
 * all it takes for both to be "in a match". The friend and their teammate play the opponent.
 */
export async function createInProgressMatch(
	factories: Factories,
	{
		name,
		friendId,
		teammateId,
		opponentId,
		tier,
		helpdesk = false,
	}: {
		name: string;
		friendId: number;
		teammateId?: number;
		opponentId?: number;
		tier?: TournamentTierNumber;
		/** Turns the tournament's helpdesk on, which also offers the teams "Request TO". */
		helpdesk?: boolean;
	},
) {
	const tournament = await factories.TournamentFactory.create(
		{
			authorId: ADMIN_ID,
			name,
			startTimes: startedTournamentTimes(),
			helpdesk: helpdesk
				? { enabled: true, readBeforeAsking: null }
				: undefined,
		},
		{ tier },
	);

	const teams = await createTeams(factories, tournament.id, [
		{ members: [friendId, ...(teammateId ? [teammateId] : [])] },
		{ members: opponentId ? [opponentId] : [] },
	]);

	const [match] = await factories.TournamentFactory.startBracket(tournament.id);
	invariant(match, "Starting the bracket created no match");

	return { tournament, teams, matchId: match.id };
}

/** An upcoming tournament where the given user's team is looking for subs. */
export async function createSubSeekingTournament(
	factories: Factories,
	{ name, subId }: { name: string; subId: number },
) {
	const tournament = await factories.TournamentFactory.create({
		authorId: ADMIN_ID,
		name,
		startTimes: upcomingTournamentTimes(),
	});

	await factories.TournamentTeamFactory.create(
		{ tournamentId: tournament.id, memberUserIds: [subId] },
		{ isLooking: true },
	);

	return { tournament };
}

/** The user waits for their next match: three teams in single elimination give the top seed a bye into the final. */
export async function createTournamentWithByeTeam(
	factories: Factories,
	{ name, waitingUserId }: { name: string; waitingUserId: number },
) {
	const tournament = await factories.TournamentFactory.create({
		authorId: ADMIN_ID,
		name,
		startTimes: startedTournamentTimes(),
	});

	await createTeams(factories, tournament.id, [
		{ members: [waitingUserId] },
		{},
		{},
	]);

	await factories.TournamentFactory.startBracket(tournament.id);

	return { tournament };
}

type StationSeed = {
	name?: string;
	locationNote?: string;
	autoAssign?: boolean;
};

/**
 * A LAN tournament (one with a venue) organized by N-ZAP with the stations given, named "Station 1",
 * "Station 2"... unless the seed names them. With teams its single elimination bracket is started and its
 * matches returned in bracket order: of 4 teams both semifinals, then the final.
 */
export async function createLanTournament(
	factories: Factories,
	{
		teamCount = 4,
		stations = [],
		startTimes,
	}: {
		teamCount?: number;
		stations?: StationSeed[];
		startTimes?: number[];
	} = {},
) {
	const tournament = await factories.TournamentFactory.create({
		authorId: NZAP_TEST_ID,
		// spread so the factory's own default is not overwritten with undefined
		...(startTimes ? { startTimes } : {}),
	});
	await factories.CalendarEventVenueFactory.create({
		eventId: tournament.eventId,
	});
	const teams = await createTeams(
		factories,
		tournament.id,
		teamSeeds(teamCount),
	);

	const createdStations: Awaited<
		ReturnType<typeof factories.TournamentStationFactory.create>
	>[] = [];
	for (const [i, station] of stations.entries()) {
		createdStations.push(
			await factories.TournamentStationFactory.create({
				tournamentId: tournament.id,
				name: `Station ${i + 1}`,
				...station,
			}),
		);
	}

	const matches =
		teamCount > 0
			? await factories.TournamentFactory.startBracket(tournament.id)
			: [];

	return { tournament, teams, stations: createdStations, matches };
}

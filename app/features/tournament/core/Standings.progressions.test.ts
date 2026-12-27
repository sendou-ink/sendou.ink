import { describe, expect, test } from "vitest";
import type * as Progression from "~/features/tournament-bracket/core/Progression";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as BracketSimulator from "~/features/tournament-bracket/core/tests/BracketSimulator";
import { progressions } from "~/features/tournament-bracket/core/tests/test-utils";
import { seededRandom } from "~/utils/random";
import { flattenStandings, tournamentStandings } from "./Standings";

const SEEDS_PER_SHAPE = 6;
const MAX_STEPS = 600;

const SE = { type: "single_elimination", settings: {} } as const;
const DE = { type: "double_elimination", settings: {} } as const;
const GROUPS = {
	type: "round_robin",
	settings: { teamsPerGroup: 4 },
} as const;

type Shape = {
	label: string;
	teamCount: number;
	/** Every starting bracket with the bracket whose winner wins the division, spelled out to not depend on the code under test. */
	divisions: Array<{ start: number; finals: number }>;
	progression: Progression.ParsedBracket[];
};

const SHAPES: Shape[] = [
	{
		label: "single elimination with an underground bracket",
		teamCount: 16,
		divisions: [{ start: 0, finals: 0 }],
		progression: progressions.singleEliminationWithUnderground,
	},
	{
		label: "double elimination with an underground bracket",
		teamCount: 12,
		divisions: [{ start: 0, finals: 0 }],
		progression: progressions.doubleEliminationWithUnderground,
	},
	{
		label: "single elimination with underground groups and finals",
		teamCount: 16,
		divisions: [{ start: 0, finals: 0 }],
		progression: [
			bracket("Main", SE),
			bracket("Underground", GROUPS, [{ bracketIdx: 0, placements: [-1] }]),
			bracket("Underground Finals", SE, [
				{ bracketIdx: 1, placements: [1, 2] },
			]),
		],
	},
	{
		label: "groups with a top cut and a consolation bracket",
		teamCount: 16,
		divisions: [{ start: 0, finals: 1 }],
		progression: [
			bracket("Groups", GROUPS),
			bracket("Top Cut", DE, [{ bracketIdx: 0, placements: [1, 2] }]),
			bracket("Consolation", SE, [{ bracketIdx: 0, placements: [3, 4] }]),
		],
	},
	{
		label: "groups with the consolation bracket listed before the top cut",
		teamCount: 16,
		divisions: [{ start: 0, finals: 2 }],
		progression: [
			bracket("Groups", GROUPS),
			bracket("Consolation", SE, [{ bracketIdx: 0, placements: [3, 4] }]),
			bracket("Top Cut", SE, [{ bracketIdx: 0, placements: [1, 2] }]),
		],
	},
	{
		label: "redemption bracket into the top cut",
		teamCount: 16,
		divisions: [{ start: 0, finals: 2 }],
		progression: progressions.multiSourceTopCut,
	},
	{
		label: "swiss into groups, top cut and underground (low ink)",
		teamCount: 16,
		divisions: [{ start: 0, finals: 3 }],
		progression: progressions.lowInk,
	},
	{
		label: "two divisions with a top cut",
		teamCount: 16,
		divisions: [
			{ start: 0, finals: 2 },
			{ start: 1, finals: 3 },
		],
		progression: progressions.manyStartBrackets,
	},
	{
		label: "two divisions with a consolation bracket listed first",
		teamCount: 16,
		divisions: [
			{ start: 0, finals: 3 },
			{ start: 1, finals: 5 },
		],
		progression: [
			bracket("A Groups", GROUPS),
			bracket("B Groups", GROUPS),
			bracket("A Consolation", SE, [{ bracketIdx: 0, placements: [3, 4] }]),
			bracket("A Top Cut", SE, [{ bracketIdx: 0, placements: [1, 2] }]),
			bracket("B Consolation", SE, [{ bracketIdx: 1, placements: [3, 4] }]),
			bracket("B Top Cut", SE, [{ bracketIdx: 1, placements: [1, 2] }]),
		],
	},
];

describe("tournamentStandings of every progression shape", () => {
	const cases = SHAPES.flatMap((shape) =>
		Array.from({ length: SEEDS_PER_SHAPE }, (_, i) => ({
			shape,
			label: shape.label,
			seed: `standings-${i}`,
		})),
	);

	test.each(cases)("$label ($seed)", ({ shape, seed }) => {
		// swiss pairing draws from Math.random
		const originalRandom = Math.random;
		const engineRandom = seededRandom(`${seed}-engine`);
		Math.random = () => engineRandom.random();

		try {
			const { whenDecided, whenEverythingPlayed } = playOut(shape, seed);

			expect(problems(whenDecided, shape)).toEqual([]);
			expect(problems(whenEverythingPlayed, shape)).toEqual([]);
		} finally {
			Math.random = originalRandom;
		}
	});
});

/** The tournament as its last finals end, other brackets possibly never started, and with everything played. */
function playOut(shape: Shape, seed: string) {
	const random = seededRandom(seed);
	let state = BracketSimulator.initialState({
		label: shape.label,
		progression: shape.progression,
		teamCount: shape.teamCount,
		maps: shape.progression.map(() => ({ count: 1, type: "BEST_OF" })),
	});
	let whenDecided: Tournament | null = null;

	for (let step = 0; step < MAX_STEPS; step++) {
		const tournament = BracketSimulator.tournamentOf(state);
		const isDecided = shape.divisions.every(
			({ finals }) => tournament.bracketByIdx(finals)!.everyMatchOver,
		);
		if (isDecided) whenDecided ??= tournament;
		if (tournament.brackets.every((candidate) => candidate.everyMatchOver)) {
			return { whenDecided: whenDecided!, whenEverythingPlayed: tournament };
		}

		const kind = (["START_BRACKET", "ADVANCE_SWISS", "REPORT_GAME"] as const)[
			Math.min(random.randomInteger(10), 2)
		];
		state = BracketSimulator.apply(state, {
			kind,
			a: random.randomInteger(1000),
			b: random.randomInteger(1000),
		}).state;
	}

	throw new Error(`${shape.label} was not over after ${MAX_STEPS} steps`);
}

function problems(tournament: Tournament, shape: Shape) {
	const result = tournamentStandings(tournament);
	const all = flattenStandings(result);
	const found: string[] = [];

	const ids = all.map((standing) => standing.team.id);
	if (new Set(ids).size !== ids.length) found.push("a team is listed twice");

	const isHalfwayThroughABracket = tournament.brackets.some(
		(candidate) => !candidate.preview && !candidate.everyMatchOver,
	);

	for (const [i, { start, finals }] of shape.divisions.entries()) {
		const standings =
			shape.divisions.length > 1 && result.type !== "single"
				? result.standings[i].standings
				: all;
		const placementOf = new Map(
			standings.map((standing) => [standing.team.id, standing.placement]),
		);

		const placements = standings.map((standing) => standing.placement);
		if (placements.some((value, idx) => value < (placements[idx - 1] ?? 1))) {
			found.push(`division ${i} is out of order: ${placements.join(" ")}`);
		}

		const champion = tournament
			.bracketByIdx(finals)!
			.standings.find((standing) => standing.placement === 1)!;
		const firsts = standings.filter((standing) => standing.placement === 1);
		if (firsts.length !== 1 || firsts[0].team.id !== champion.team.id) {
			found.push(
				`division ${i} has team ${firsts.map((first) => first.team.id).join(" & ")} 1st, not its winner ${champion.team.id}`,
			);
		}

		if (isHalfwayThroughABracket) continue;

		const missing = tournament
			.bracketByIdx(start)!
			.participantTournamentTeamIds.filter((id) => !placementOf.has(id));
		if (missing.length > 0) {
			found.push(`division ${i} is missing teams ${missing.join(", ")}`);
		}
	}

	return found;
}

function bracket(
	name: string,
	format: Pick<Progression.ParsedBracket, "type" | "settings">,
	sources?: Progression.ParsedBracket["sources"],
): Progression.ParsedBracket {
	return { ...format, name, requiresCheckIn: false, sources };
}

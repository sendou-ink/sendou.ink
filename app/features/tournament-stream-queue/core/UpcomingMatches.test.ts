import { describe, expect, test } from "vitest";
import type {
	StreamQueueUpcomingMatch,
	StreamQueueUpcomingRound,
} from "./StreamQueueBoard";
import * as UpcomingMatches from "./UpcomingMatches";

let nextMatchId = 1;

const match = ({
	teams = ["Alpha", "Bravo"],
	winrate = null,
	seedQuality = null,
}: {
	teams?: [string, string | null];
	winrate?: number | null;
	seedQuality?: 1 | 2 | 3 | 4 | 5 | null;
}): StreamQueueUpcomingMatch => {
	const id = nextMatchId++;

	return {
		id,
		name: `Match ${id}`,
		status: "PENDING",
		pair: null,
		queuedCounts: [0, 0],
		score: [0, 0],
		teams: [
			{ id: id * 10, name: teams[0], isEstimate: false },
			teams[1] === null
				? null
				: { id: id * 10 + 1, name: teams[1], isEstimate: false },
		],
		ratings:
			seedQuality === null
				? null
				: {
						seedQuality,
						closeness:
							winrate === null
								? null
								: { rating: 3, favouriteIdx: 0, favouriteWinrate: winrate },
					},
	};
};

const round = (
	key: string,
	bracketIdx: number,
	matches: StreamQueueUpcomingMatch[],
): StreamQueueUpcomingRound => ({
	key,
	bracketIdx,
	name: key,
	pickedMatchCount: 0,
	matches,
});

const namesOf = (rounds: StreamQueueUpcomingRound[]) =>
	rounds.map((upcomingRound) =>
		upcomingRound.matches.map((upcomingMatch) => upcomingMatch.name),
	);

const DEFAULTS = { sort: "playOrder", round: null, team: "" } as const;

describe("UpcomingMatches.arrange", () => {
	const close = match({ winrate: 0.52, seedQuality: 1 });
	const oneSided = match({ winrate: 0.9, seedQuality: 5 });
	const noSkill = match({ seedQuality: 3 });
	const tbd = match({ teams: ["Alpha", null] });
	const rounds = [round("0:1", 0, [tbd, oneSided, noSkill, close])];

	test.each([
		{ sort: "playOrder", expected: [tbd, oneSided, noSkill, close] },
		{ sort: "closeness", expected: [close, oneSided, tbd, noSkill] },
		{ sort: "seedQuality", expected: [oneSided, noSkill, close, tbd] },
	] as const)(
		"sorts by $sort within the round, the unrated last",
		({ sort, expected }) => {
			expect(
				namesOf(UpcomingMatches.arrange(rounds, { ...DEFAULTS, sort })),
			).toEqual([expected.map((upcomingMatch) => upcomingMatch.name)]);
		},
	);

	test("keeps the rounds in play order", () => {
		const first = match({ seedQuality: 1 });
		const second = match({ seedQuality: 5 });

		expect(
			namesOf(
				UpcomingMatches.arrange(
					[round("0:1", 0, [first]), round("0:2", 0, [second])],
					{ ...DEFAULTS, sort: "seedQuality" },
				),
			),
		).toEqual([[first.name], [second.name]]);
	});

	const first = match({});
	const second = match({});
	const otherBracket = match({});
	const filterRounds = [
		round("0:1", 0, [first]),
		round("0:2", 0, [second]),
		round("1:1", 1, [otherBracket]),
	];

	test.each([
		{
			why: "every round",
			filter: null,
			expected: [[first], [second], [otherBracket]],
		},
		{ why: "one round", filter: "0:2", expected: [[second]] },
		{
			why: "a whole bracket",
			filter: UpcomingMatches.roundFilterOfBracket(0),
			expected: [[first], [second]],
		},
		{ why: "a round that is gone", filter: "0:9", expected: [] },
	])("filters to $why", ({ filter, expected }) => {
		expect(
			namesOf(
				UpcomingMatches.arrange(filterRounds, { ...DEFAULTS, round: filter }),
			),
		).toEqual(
			expected.map((roundMatches) =>
				roundMatches.map((upcomingMatch) => upcomingMatch.name),
			),
		);
	});

	const olive = match({ teams: ["Team Olive", "Bravo"] });
	const estimated = match({ teams: ["Charlie", "Órbita"] });
	const searchRounds = [
		round("0:1", 0, [olive]),
		round("0:2", 0, [estimated, tbd]),
	];

	test.each([
		{ why: "case-insensitively", team: "olive", expected: [[olive]] },
		{ why: "either team", team: "bravo", expected: [[olive]] },
		{ why: "ignoring accents", team: "orbita", expected: [[estimated]] },
		{ why: "trimmed", team: "  olive ", expected: [[olive]] },
		{ why: "leaving out rounds with no match", team: "nobody", expected: [] },
	])("searches team names $why", ({ team, expected }) => {
		expect(
			namesOf(UpcomingMatches.arrange(searchRounds, { ...DEFAULTS, team })),
		).toEqual(
			expected.map((roundMatches) =>
				roundMatches.map((upcomingMatch) => upcomingMatch.name),
			),
		);
	});
});

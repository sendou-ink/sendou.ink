import { describe, expect, test } from "vitest";
import type {
	StreamQueueUpcomingMatch,
	StreamQueueUpcomingRound,
} from "./StreamQueueBoard";
import * as UpcomingMatches from "./UpcomingMatches";

let nextMatchId = 1;
const NOW = Temporal.Instant.from("2026-12-02T12:00:00Z").epochMilliseconds;
const MINUTE = 60_000;

const match = ({
	teams = ["Alpha", "Bravo"],
	winrate = null,
	seedQuality = null,
	etaMinutes = 0,
	etaRangeMinutes = 10,
}: {
	teams?: [string, string | null];
	winrate?: number | null;
	seedQuality?: 1 | 2 | 3 | 4 | 5 | null;
	/** From now until the match is playable, the range's earliest end. `null` for no estimate. */
	etaMinutes?: number | null;
	/** From the range's earliest end to its latest. */
	etaRangeMinutes?: number;
}): StreamQueueUpcomingMatch => {
	const id = nextMatchId++;

	return {
		id,
		name: `Match ${id}`,
		status: "PENDING",
		pair: null,
		queuedCounts: [0, 0],
		score: [0, 0],
		eta:
			etaMinutes === null
				? null
				: {
						earliest: NOW + etaMinutes * MINUTE,
						latest: NOW + (etaMinutes + etaRangeMinutes) * MINUTE,
					},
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

const DEFAULTS = {
	sort: "playOrder",
	round: null,
	team: "",
	showAll: true,
	now: NOW,
} as const;

describe("UpcomingMatches.arrange", () => {
	const close = match({ winrate: 0.52, seedQuality: 1, etaMinutes: 30 });
	const oneSided = match({ winrate: 0.9, seedQuality: 5, etaMinutes: 10 });
	const noSkill = match({ seedQuality: 3, etaMinutes: 20 });
	const tbd = match({ teams: ["Alpha", null], etaMinutes: null });
	const rounds = [round("0:1", 0, [tbd, oneSided, noSkill, close])];

	test.each([
		{ sort: "playOrder", expected: [tbd, oneSided, noSkill, close] },
		{ sort: "eta", expected: [oneSided, noSkill, close, tbd] },
		{ sort: "closeness", expected: [close, oneSided, tbd, noSkill] },
		{ sort: "seedQuality", expected: [oneSided, noSkill, close, tbd] },
	] as const)(
		"sorts by $sort within the round, the unrated last",
		({ sort, expected }) => {
			expect(
				namesOf(UpcomingMatches.arrange(rounds, { ...DEFAULTS, sort }).rounds),
			).toEqual([expected.map((upcomingMatch) => upcomingMatch.name)]);
		},
	);

	test("sorts by the middle of the estimate, not its earliest end", () => {
		const wideRange = match({ etaMinutes: 10, etaRangeMinutes: 60 });
		const narrowRange = match({ etaMinutes: 20, etaRangeMinutes: 10 });

		expect(
			namesOf(
				UpcomingMatches.arrange([round("0:1", 0, [wideRange, narrowRange])], {
					...DEFAULTS,
					sort: "eta",
				}).rounds,
			),
		).toEqual([[narrowRange.name, wideRange.name]]);
	});

	test.each(["eta", "closeness", "seedQuality"] as const)(
		"keeps play order between matches the %s sort ranks the same",
		(sort) => {
			const tied = [1, 2, 3].map(() => match({ seedQuality: 3, winrate: 0.6 }));

			expect(
				namesOf(
					UpcomingMatches.arrange([round("0:1", 0, tied)], {
						...DEFAULTS,
						sort,
					}).rounds,
				),
			).toEqual([tied.map((upcomingMatch) => upcomingMatch.name)]);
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
				).rounds,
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
				UpcomingMatches.arrange(filterRounds, { ...DEFAULTS, round: filter })
					.rounds,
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
			namesOf(
				UpcomingMatches.arrange(searchRounds, { ...DEFAULTS, team }).rounds,
			),
		).toEqual(
			expected.map((roundMatches) =>
				roundMatches.map((upcomingMatch) => upcomingMatch.name),
			),
		);
	});

	test("leaves out matches far off or with no estimate unless every match is asked for", () => {
		const soon = match({ etaMinutes: 85 });
		const farOff = match({ etaMinutes: 95 });
		const unknown = match({ etaMinutes: null });
		const etaRounds = [
			round("0:1", 0, [soon, farOff]),
			round("0:2", 0, [unknown]),
		];

		expect(
			UpcomingMatches.arrange(etaRounds, { ...DEFAULTS, showAll: false }),
		).toEqual({ rounds: [round("0:1", 0, [soon])], farOffCount: 2 });
		expect(UpcomingMatches.arrange(etaRounds, DEFAULTS)).toEqual({
			rounds: etaRounds,
			farOffCount: 0,
		});
	});

	test.each([
		{ why: "exactly 90 minutes out", etaMinutes: 90, isLeftOut: false },
		{
			why: "a second past 90 minutes",
			etaMinutes: 90 + 1 / 60,
			isLeftOut: true,
		},
		{ why: "playable already", etaMinutes: -30, isLeftOut: false },
	])("far off, $why: left out $isLeftOut", ({ etaMinutes, isLeftOut }) => {
		const upcomingMatch = match({ etaMinutes });

		expect(
			UpcomingMatches.arrange([round("0:1", 0, [upcomingMatch])], {
				...DEFAULTS,
				showAll: false,
			}).farOffCount,
		).toBe(isLeftOut ? 1 : 0);
	});

	test("goes by the earliest end of the estimate for far off", () => {
		const upcomingMatch = match({ etaMinutes: 80, etaRangeMinutes: 120 });

		expect(
			UpcomingMatches.arrange([round("0:1", 0, [upcomingMatch])], {
				...DEFAULTS,
				showAll: false,
			}).farOffCount,
		).toBe(0);
	});

	test("counts only far off matches the other filters let through", () => {
		const farOff = match({ teams: ["Team Olive", "Bravo"], etaMinutes: 120 });
		const otherFarOff = match({ teams: ["Charlie", "Delta"], etaMinutes: 120 });

		expect(
			UpcomingMatches.arrange([round("0:1", 0, [farOff, otherFarOff])], {
				...DEFAULTS,
				showAll: false,
				team: "olive",
			}).farOffCount,
		).toBe(1);
	});
});

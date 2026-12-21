import type { TournamentTiebreaker } from "~/db/tables-json";
import type { Standing } from "./Bracket";

type TiebreakerStats = NonNullable<Standing["stats"]>;

export interface Tiebreaker {
	id: TournamentTiebreaker;
	/** Column header of the standings table */
	label: string;
	/** Explanation of the label, shown as its tooltip */
	description: string;
	/** Negative when `a` ranks above `b`, positive when below and 0 when the tiebreaker does not separate them */
	compare: (a: TiebreakerStats, b: TiebreakerStats) => number;
	/** Value shown in the standings table */
	format: (stats: TiebreakerStats) => string;
}

const SET_RECORD = defineTiebreaker(
	"SET_RECORD",
	"W/L",
	"Set wins and losses",
	(a, b) =>
		higherFirst(a.setWins, b.setWins) || lowerFirst(a.setLosses, b.setLosses),
	(stats) => `${stats.setWins}/${stats.setLosses}`,
);

const ROUND_ROBIN: Tiebreaker[] = [
	defineTiebreaker(
		"WINS_AGAINST_TIED",
		"TB",
		"Wins against tied opponents",
		(a, b) => higherFirst(a.winsAgainstTied, b.winsAgainstTied),
		(stats) => String(stats.winsAgainstTied),
	),
	defineTiebreaker(
		"MAP_RECORD",
		"W/L (M)",
		"Map wins and losses",
		compareMapWinsAndLosses,
		formatMapWinsAndLosses,
	),
	defineTiebreaker(
		"KNOCKOUTS",
		"KOs",
		"Number of maps knocked out",
		(a, b) => higherFirst(a.koCount ?? 0, b.koCount ?? 0),
		(stats) => String(stats.koCount ?? 0),
	),
];

const SWISS: Tiebreaker[] = [
	defineTiebreaker(
		"LOSSES_AGAINST_TIED",
		"TB",
		"Losses against tied opponents",
		// Unlike round robin (wins against tied), Swiss counts
		// losses because not every tied team has played each other: wins would favor teams who
		// faced more tied peers, losses are schedule-independent. winsAgainstTied is display only.
		(a, b) => lowerFirst(a.lossesAgainstTied ?? 0, b.lossesAgainstTied ?? 0),
		(stats) => String((stats.lossesAgainstTied ?? 0) * -1),
	),
	defineTiebreaker(
		"OPPONENT_SET_WIN_PERCENTAGE",
		"OW%",
		"Opponents' set win percentage average",
		(a, b) =>
			higherFirst(
				a.opponentSetWinPercentage ?? 0,
				b.opponentSetWinPercentage ?? 0,
			),
		(stats) => stats.opponentSetWinPercentage?.toFixed(2) ?? "",
	),
	defineTiebreaker(
		"MAP_RECORD",
		"W/L (M)",
		"Map wins and losses",
		compareMapWinsAndLosses,
		formatMapWinsAndLosses,
	),
	defineTiebreaker(
		"OPPONENT_MAP_WIN_PERCENTAGE",
		"OW% (M)",
		"Opponents' map win percentage average",
		// must rank below map wins so throwing maps is not optimal
		(a, b) =>
			higherFirst(
				a.opponentMapWinPercentage ?? 0,
				b.opponentMapWinPercentage ?? 0,
			),
		(stats) => stats.opponentMapWinPercentage?.toFixed(2) ?? "",
	),
];

export const ALL_IDS = [
	"SET_RECORD",
	"WINS_AGAINST_TIED",
	"LOSSES_AGAINST_TIED",
	"MAP_RECORD",
	"KNOCKOUTS",
	"OPPONENT_SET_WIN_PERCENTAGE",
	"OPPONENT_MAP_WIN_PERCENTAGE",
] as const satisfies readonly TournamentTiebreaker[];

/** Returns the selected stage order, falling back to defaults for missing or stale settings. */
export function forStage(
	type: string,
	order?: readonly TournamentTiebreaker[] | null,
) {
	const defaults = definitionsFor(type);
	if (defaults.length === 0) return [];

	return [SET_RECORD, ...orderableForStage(type, order)];
}

/** Returns the selected stage order without the fixed set-record tiebreaker. */
export function orderableForStage(
	type: string,
	order?: readonly TournamentTiebreaker[] | null,
) {
	const defaults = definitionsFor(type);
	const definitionsById = new Map(
		defaults.map((definition) => [definition.id, definition]),
	);
	const used = new Set<TournamentTiebreaker>();
	const ordered: Tiebreaker[] = [];

	for (const id of order ?? []) {
		const definition = definitionsById.get(id);
		if (!definition || used.has(id)) continue;

		ordered.push(definition);
		used.add(id);
	}

	for (const definition of defaults) {
		if (used.has(definition.id)) continue;

		ordered.push(definition);
	}

	return ordered;
}

/** Whether an order lists every supported tiebreaker for the stage exactly once. */
export function isValidOrder(
	type: string,
	order: readonly TournamentTiebreaker[],
) {
	const defaults = definitionsFor(type);
	return (
		order.length === defaults.length &&
		new Set(order).size === order.length &&
		order.every((id) => defaults.some((definition) => definition.id === id))
	);
}

/** Compares two teams' stats by each tiebreaker in order, the first one that separates them decides. */
export function compare(
	tiebreakers: Tiebreaker[],
	a: TiebreakerStats,
	b: TiebreakerStats,
) {
	for (const tiebreaker of tiebreakers) {
		const result = tiebreaker.compare(a, b);
		if (result !== 0) return result;
	}

	return 0;
}

function definitionsFor(type: string): Tiebreaker[] {
	switch (type) {
		case "round_robin":
			return ROUND_ROBIN;
		case "swiss":
			return SWISS;
		default:
			return [];
	}
}

function defineTiebreaker(
	id: TournamentTiebreaker,
	label: string,
	description: string,
	compareFn: Tiebreaker["compare"],
	format: Tiebreaker["format"],
): Tiebreaker {
	return { id, label, description, compare: compareFn, format };
}

function higherFirst(a: number, b: number) {
	return Math.sign(b - a);
}

function lowerFirst(a: number, b: number) {
	return Math.sign(a - b);
}

// also map losses because we want a team who dropped more maps ranked lower
function compareMapWinsAndLosses(a: TiebreakerStats, b: TiebreakerStats) {
	return (
		higherFirst(a.mapWins, b.mapWins) || lowerFirst(a.mapLosses, b.mapLosses)
	);
}

function formatMapWinsAndLosses(stats: TiebreakerStats) {
	return `${stats.mapWins}/${stats.mapLosses}`;
}

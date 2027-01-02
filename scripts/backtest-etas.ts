/**
 * Backtests the online ETA simulation (`EtaSimulation`): replays finalized online tournaments at points in time, every
 * `--step` minutes while their brackets were played, and compares when each match not playable yet was predicted to
 * become playable with when it did (`TournamentMatch.startedAt`). Prints the error by how far out the match was.
 * Read-only, run against the sandbox DB.
 *
 * pnpm run backtest:etas                                   200 tournaments of 2026 (same ones every time)
 * pnpm run backtest:etas --sample=50 --since=2026-06-01
 * pnpm run backtest:etas --id=4224                         one tournament
 * pnpm run backtest:etas --minutesPerGame=6.5,7 --startOverheadMinutes=2,3,4
 *                                                          any `OnlineConstants` field takes a list,
 *                                                          every combination, one summary line each
 */
import * as R from "remeda";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentData } from "~/features/tournament-bracket/core/Tournament.server";
import * as EtaSimulation from "~/features/tournament-stations/core/EtaSimulation";
import { earliest, latest } from "~/utils/dates";
import { logger } from "~/utils/logger";
import { seededRandom } from "~/utils/random";
import { bracketDataAt } from "./backtest-etas/bracket-data-at";
import * as Queries from "./backtest-etas/queries";
import * as ReplayQueries from "./replay-brackets/queries";

const SAMPLE_SEED = "backtest-etas";
const DEFAULT_SAMPLE = 200;
const DEFAULT_SINCE = "2026-01-01";
const DEFAULT_STEP_MINUTES = 10;
/** Upper ends of the horizon buckets, minutes from the point in time to the match becoming playable. */
const HORIZON_BUCKETS = [
	10,
	20,
	30,
	45,
	60,
	90,
	120,
	180,
	Number.POSITIVE_INFINITY,
];
/** Horizons the summary line of a constants combination covers, what the stream page shows by default. */
const SUMMARY_MAX_HORIZON_MINUTES = 90;
const CONSTANT_KEYS = Object.keys(EtaSimulation.ETA_CONSTANTS.ONLINE) as Array<
	keyof EtaSimulation.OnlineConstants
>;
const OPTION_NAMES = ["id", "sample", "since", "step", ...CONSTANT_KEYS];
const STAT_LABELS = [
	"bias",
	"median |err|",
	"p80 |err|",
	"in range",
	"width",
] as const;

interface Sample {
	horizonMinutes: number;
	/** `null` when the simulation gave no estimate. */
	prediction: {
		/** Predicted minus actual, of the range's middle. */
		errorMinutes: number;
		isInRange: boolean;
		widthMinutes: number;
	} | null;
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const constantSets = combinations(args);

	const tournamentIds =
		typeof args.id === "number"
			? [args.id]
			: seededRandom(SAMPLE_SEED)
					.seededShuffle(await Queries.onlineTournamentIds(args.since))
					.slice(0, args.sample)
					.sort((a, b) => a - b);

	logger.info(
		`Backtesting ${tournamentIds.length} tournaments, ${constantSets.length} constant combinations`,
	);

	const samplesBySet = constantSets.map((): Sample[] => []);
	let failedCount = 0;
	const startedAt = performance.now();
	for (const [i, tournamentId] of tournamentIds.entries()) {
		try {
			const samples = await backtestTournament({
				tournamentId,
				constantSets,
				stepMinutes: args.step,
			});
			for (const [setIdx, setSamples] of samples.entries()) {
				for (const sample of setSamples) samplesBySet[setIdx].push(sample);
			}
		} catch (error) {
			if (typeof args.id === "number") throw error;

			failedCount++;
			logger.error(
				`Tournament ${tournamentId} failed to replay: ${error instanceof Error ? error.message : String(error)}`,
			);
		}

		if ((i + 1) % 25 === 0) logger.info(`${i + 1} / ${tournamentIds.length}`);
	}

	logger.info(
		`Done in ${((performance.now() - startedAt) / 1000).toFixed(1)}s, ${failedCount} tournaments failed to replay\n`,
	);

	if (constantSets.length === 1) {
		logger.info(horizonReport(samplesBySet[0]));
		return;
	}

	logger.info(
		summaryReport(
			constantSets.map((constants, idx) => ({
				constants,
				samples: samplesBySet[idx],
			})),
		),
	);
}

async function backtestTournament({
	tournamentId,
	constantSets,
	stepMinutes,
}: {
	tournamentId: number;
	constantSets: EtaSimulation.OnlineConstants[];
	stepMinutes: number;
}) {
	const raw = await tournamentData(tournamentId);
	if (!raw) throw new Error(`Tournament ${tournamentId} not found`);

	const games = await ReplayQueries.gameResults(tournamentId);
	const [firstStageStart, ...otherStageStarts] = raw.data.stage.flatMap(
		(stage) => stage.createdAt ?? [],
	);
	const [firstGame, ...otherGames] = games;
	const result = constantSets.map((): Sample[] => []);
	if (!firstStageStart || !firstGame) return result;

	const firstAt = earliest(firstStageStart, ...otherStageStarts);
	const lastAt = latest(
		firstGame.createdAt,
		...otherGames.map((game) => game.createdAt),
	);

	for (
		let at = firstAt;
		Temporal.Instant.compare(at, lastAt) < 0;
		at = at.add({ minutes: stepMinutes })
	) {
		const data = bracketDataAt({ data: raw.data, games, at });
		if (!data) continue;

		const targets = data.match.flatMap((match) => {
			const actual = raw.data.match.find(
				(candidate) => candidate.id === match.id,
			)?.startedAt;
			const isBye = !match.opponent1 || !match.opponent2;
			return !isBye && actual && Temporal.Instant.compare(actual, at) > 0
				? [{ matchId: match.id, actual }]
				: [];
		});
		if (targets.length === 0) continue;

		const tournament = new Tournament({
			...raw,
			ctx: { ...raw.ctx, isFinalized: 0, streamQueue: [] },
			data,
		});

		for (const [setIdx, onlineConstants] of constantSets.entries()) {
			const { matchStarts } = EtaSimulation.simulate({
				tournament,
				stationIds: [],
				placements: [],
				now: at.epochMilliseconds,
				onlineConstants,
			});

			for (const { matchId, actual } of targets) {
				const range = matchStarts.get(matchId);
				const actualMs = actual.epochMilliseconds;

				result[setIdx].push({
					horizonMinutes: at.until(actual).total("minutes"),
					prediction: range
						? {
								errorMinutes:
									((range.earliest + range.latest) / 2 - actualMs) / 60_000,
								isInRange:
									range.earliest <= actualMs && actualMs <= range.latest,
								widthMinutes: (range.latest - range.earliest) / 60_000,
							}
						: null,
				});
			}
		}
	}

	return result;
}

function horizonReport(samples: Sample[]) {
	const rows = HORIZON_BUCKETS.map((maxMinutes, idx) => {
		const minMinutes = HORIZON_BUCKETS[idx - 1] ?? 0;
		return {
			label:
				maxMinutes === Number.POSITIVE_INFINITY
					? `${minMinutes}+ min`
					: `${minMinutes}–${maxMinutes} min`,
			...stats(
				samples.filter(
					(sample) =>
						sample.horizonMinutes > minMinutes &&
						sample.horizonMinutes <= maxMinutes,
				),
			),
		};
	});

	return [
		"horizon       samples  estimated  bias   median |err|  p80 |err|  in range  width",
		...rows.map((row) =>
			[
				row.label.padEnd(13),
				String(row.count).padStart(7),
				percent(row.estimatedShare).padStart(10),
				signed(row.medianError).padStart(6),
				minutes(row.medianAbsError).padStart(14),
				minutes(row.p80AbsError).padStart(10),
				percent(row.inRangeShare).padStart(9),
				minutes(row.medianWidth).padStart(6),
			].join(" "),
		),
		"",
		"bias: median of predicted minus actual (minutes), err: of the range's middle, in range: actual within the range",
	].join("\n");
}

function summaryReport(
	sets: Array<{ constants: EtaSimulation.OnlineConstants; samples: Sample[] }>,
) {
	const rows = sets.map(({ constants, samples }) => ({
		constants,
		...stats(
			samples.filter(
				(sample) => sample.horizonMinutes <= SUMMARY_MAX_HORIZON_MINUTES,
			),
		),
	}));

	return [
		`Matches up to ${SUMMARY_MAX_HORIZON_MINUTES} min out`,
		[...CONSTANT_KEYS, ...STAT_LABELS].join("  "),
		...R.sortBy(
			rows,
			(row) => row.medianAbsError ?? Number.POSITIVE_INFINITY,
		).map((row) =>
			[
				...CONSTANT_KEYS.map((key) =>
					String(row.constants[key]).padStart(key.length),
				),
				...[
					signed(row.medianError),
					minutes(row.medianAbsError),
					minutes(row.p80AbsError),
					percent(row.inRangeShare),
					minutes(row.medianWidth),
				].map((value, idx) => value.padStart(STAT_LABELS[idx].length)),
			].join("  "),
		),
	].join("\n");
}

function stats(samples: Sample[]) {
	const predictions = samples.flatMap((sample) =>
		sample.prediction ? [sample.prediction] : [],
	);
	const absErrors = predictions.map((prediction) =>
		Math.abs(prediction.errorMinutes),
	);

	return {
		count: samples.length,
		estimatedShare:
			samples.length > 0 ? predictions.length / samples.length : null,
		medianError: quantile(
			predictions.map((prediction) => prediction.errorMinutes),
			0.5,
		),
		medianAbsError: quantile(absErrors, 0.5),
		p80AbsError: quantile(absErrors, 0.8),
		inRangeShare:
			predictions.length > 0
				? predictions.filter((prediction) => prediction.isInRange).length /
					predictions.length
				: null,
		medianWidth: quantile(
			predictions.map((prediction) => prediction.widthMinutes),
			0.5,
		),
	};
}

function quantile(values: number[], q: number) {
	if (values.length === 0) return null;

	const sorted = values.toSorted((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

function percent(value: number | null) {
	return value === null ? "–" : `${Math.round(value * 100)}%`;
}

function minutes(value: number | null) {
	return value === null ? "–" : value.toFixed(1);
}

function signed(value: number | null) {
	if (value === null) return "–";
	return `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
}

function combinations(args: ReturnType<typeof parseArgs>) {
	let result: EtaSimulation.OnlineConstants[] = [
		EtaSimulation.ETA_CONSTANTS.ONLINE,
	];
	for (const key of CONSTANT_KEYS) {
		const values = args.constants[key];
		if (!values) continue;

		result = result.flatMap((constants) =>
			values.map((value) => ({ ...constants, [key]: value })),
		);
	}

	return result;
}

function parseArgs(argv: string[]) {
	for (const arg of argv) {
		const name = arg.match(/^--([^=]+)=/)?.[1];
		if (!name || !OPTION_NAMES.includes(name)) {
			throw new Error(
				`Unknown argument ${arg}, the options are ${OPTION_NAMES.map((option) => `--${option}=`).join(" ")}`,
			);
		}
	}

	const value = (name: string) =>
		argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
	const positiveInteger = (name: string) => {
		const raw = value(name);
		if (raw === undefined) return undefined;

		const parsed = Number(raw);
		if (!Number.isInteger(parsed) || parsed <= 0) {
			throw new Error(`--${name} must be a positive integer`);
		}
		return parsed;
	};
	const numberList = (name: string) => {
		const raw = value(name);
		if (raw === undefined) return undefined;

		const parsed = raw.split(",").map(Number);
		if (parsed.some((number) => !Number.isFinite(number) || number < 0)) {
			throw new Error(`--${name} must be a comma separated list of numbers`);
		}
		return parsed;
	};
	const date = (name: string) => {
		const raw = value(name);
		if (raw === undefined) return undefined;

		try {
			return startOfDay(raw);
		} catch (error) {
			throw new Error(`--${name} must be a date like ${DEFAULT_SINCE}`, {
				cause: error,
			});
		}
	};

	return {
		id: positiveInteger("id"),
		sample: positiveInteger("sample") ?? DEFAULT_SAMPLE,
		since: date("since") ?? startOfDay(DEFAULT_SINCE),
		step: positiveInteger("step") ?? DEFAULT_STEP_MINUTES,
		constants: R.mapToObj(CONSTANT_KEYS, (key) => [key, numberList(key)]),
	};
}

function startOfDay(date: string) {
	return Temporal.PlainDate.from(date).toZonedDateTime("UTC").toInstant();
}

main().catch((error) => {
	logger.error(error);
	process.exit(1);
});

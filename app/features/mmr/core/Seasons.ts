import { Config } from "~/config";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";

/** How long past a season's end its matches can still resolve: 24h stale match routine after a buzzer-beater creation, plus up to an hour of scheduling lag. */
const REPORTING_GRACE_HOURS = 25;

/**
 * How far before a season's reporting range the `GroupMember` rows of its matches can have been created.
 * No membership in the database has ever preceded its season's start (90+ days of margin), so this is
 * insurance for a group formed just before a boundary rather than a bound on how long a group lives.
 */
const GROUP_LIFETIME_MAX_DAYS = 7;

/** Seasons (`nth` from 0) with when they start and end. Outside production the list is a test set that keeps a season always open. */
export const list =
	// when we do pnpm run setup NODE_ENV is not set -> use test seasons
	!process.env.NODE_ENV ||
	IS_E2E_TEST_RUN ||
	(process.env.NODE_ENV === "development" && !Config.prodMode)
		? ([
				{
					nth: 0,
					starts: Temporal.Instant.from("2023-08-14T17:00:00Z"),
					ends: Temporal.Instant.from("2023-08-27T20:59:59.999Z"),
				},
				{
					nth: 1,
					starts: Temporal.Instant.from("2023-09-11T17:00:00Z"),
					ends: Temporal.Instant.from("2030-11-17T20:59:59.999Z"),
				},
			] as const)
		: ([
				{
					nth: 0,
					starts: Temporal.Instant.from("2023-08-14T17:00:00Z"),
					ends: Temporal.Instant.from("2023-08-27T20:59:59.999Z"),
				},
				{
					nth: 1,
					starts: Temporal.Instant.from("2023-09-11T17:00:00Z"),
					ends: Temporal.Instant.from("2023-11-19T20:59:59.999Z"),
				},
				{
					nth: 2,
					starts: Temporal.Instant.from("2023-12-04T17:00:00Z"),
					ends: Temporal.Instant.from("2024-02-18T20:59:59.999Z"),
				},
				{
					nth: 3,
					starts: Temporal.Instant.from("2024-03-04T17:00:00Z"),
					ends: Temporal.Instant.from("2024-05-19T20:59:59.999Z"),
				},
				{
					nth: 4,
					starts: Temporal.Instant.from("2024-06-03T17:00:00Z"),
					ends: Temporal.Instant.from("2024-08-18T20:59:59.999Z"),
				},
				{
					nth: 5,
					starts: Temporal.Instant.from("2024-09-02T17:00:00Z"),
					ends: Temporal.Instant.from("2024-11-17T22:59:59.999Z"),
				},
				{
					nth: 6,
					starts: Temporal.Instant.from("2024-12-02T18:00:00Z"),
					ends: Temporal.Instant.from("2025-02-16T21:59:59.999Z"),
				},
				{
					nth: 7,
					starts: Temporal.Instant.from("2025-03-07T18:00:00Z"),
					ends: Temporal.Instant.from("2025-05-25T21:59:59.999Z"),
				},
				{
					nth: 8,
					starts: Temporal.Instant.from("2025-06-16T18:00:00Z"),
					ends: Temporal.Instant.from("2025-08-24T22:00:00Z"),
				},
				{
					nth: 9,
					starts: Temporal.Instant.from("2025-09-08T17:00:00Z"),
					ends: Temporal.Instant.from("2025-11-23T22:00:00Z"),
				},
				{
					nth: 10,
					starts: Temporal.Instant.from("2025-12-08T17:00:00Z"),
					ends: Temporal.Instant.from("2026-02-22T22:00:00Z"),
				},
				{
					nth: 11,
					starts: Temporal.Instant.from("2026-03-09T17:00:00Z"),
					ends: Temporal.Instant.from("2026-05-17T22:00:00Z"),
				},
				{
					nth: 12,
					starts: Temporal.Instant.from("2026-06-01T17:00:00Z"),
					ends: Temporal.Instant.from("2026-08-23T22:00:00Z"),
				},
				{
					nth: 13,
					starts: Temporal.Instant.from("2026-09-01T17:00:00Z"),
					ends: Temporal.Instant.from("2026-11-22T22:00:00Z"),
				},
				{
					nth: 14,
					starts: Temporal.Instant.from("2026-12-01T17:00:00Z"),
					ends: Temporal.Instant.from("2027-02-21T22:00:00Z"),
				},
			] as const);

export type ListItem = (typeof list)[number];

export function currentOrPrevious(time?: Temporal.Instant): ListItem | null {
	const _currentSeason = current(time);
	if (_currentSeason) return _currentSeason;

	return previous(time);
}

export function previous(time = Temporal.Now.instant()): ListItem | null {
	let latestPreviousSeason: ListItem | null = null;
	for (const season of list) {
		if (Temporal.Instant.compare(time, season.ends) > 0)
			latestPreviousSeason = season;
	}

	return latestPreviousSeason;
}

let seasonEndedOverride = false;

/** Tests only: makes `current()` for "now" resolve to `null` as if every season had ended; an explicit time still resolves normally. */
export function DANGEROUS_setSeasonEndedOverride(seasonEnded: boolean) {
	seasonEndedOverride = seasonEnded;
}

/** Whether {@link DANGEROUS_setSeasonEndedOverride} is in effect. */
export function isSeasonEndedOverridden() {
	return seasonEndedOverride;
}

export function current(time?: Temporal.Instant): ListItem | null {
	if (seasonEndedOverride && !time) return null;

	const resolvedTime = time ?? Temporal.Now.instant();

	for (const season of list) {
		if (
			Temporal.Instant.compare(resolvedTime, season.starts) >= 0 &&
			Temporal.Instant.compare(resolvedTime, season.ends) <= 0
		) {
			return season;
		}
	}

	return null;
}

export function next(time = Temporal.Now.instant()): ListItem | null {
	for (const season of list) {
		if (Temporal.Instant.compare(time, season.starts) < 0) return season;
	}

	return null;
}

/** Start and end of season `nth`. @throws if the season does not exist. */
export function nthToDateRange(nth: number) {
	const seasonObject = list[nth];
	if (!seasonObject) {
		throw new Error(`Season ${nth} not found`);
	}

	return {
		starts: seasonObject.starts,
		ends: seasonObject.ends,
	};
}

/** The range a season's results can land in: the season plus the reporting grace period. @throws if the season does not exist. */
export function nthToReportingDateRange(nth: number) {
	const { starts, ends } = nthToDateRange(nth);

	return {
		starts,
		ends: ends.add({ hours: REPORTING_GRACE_HOURS }),
	};
}

/**
 * When the members of the season's SendouQ matches joined their groups: the reporting range
 * widened by {@link GROUP_LIFETIME_MAX_DAYS}.
 */
export function nthToGroupMembershipDateRange(nth: number) {
	const { starts, ends } = nthToReportingDateRange(nth);

	return {
		starts: starts.subtract({ hours: 24 * GROUP_LIFETIME_MAX_DAYS }),
		ends,
	};
}

/** Numbers of seasons started by `time` (default now), newest first; `[0]` if none have. */
export function allStarted(time = Temporal.Now.instant()) {
	const startedSeasons = list.filter(
		(s) => Temporal.Instant.compare(time, s.starts) >= 0,
	);
	if (startedSeasons.length > 0) {
		return startedSeasons.map((s) => s.nth).reverse();
	}

	return [0];
}
/** Numbers of seasons finished by `time` (default now), newest first. */
export function allFinished(time = Temporal.Now.instant()) {
	const finishedSeasons = list.filter(
		(s) => Temporal.Instant.compare(time, s.ends) > 0,
	);
	return finishedSeasons.map((s) => s.nth).reverse();
}

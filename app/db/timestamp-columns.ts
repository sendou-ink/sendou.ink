/**
 * Which columns the dialect reads as `Temporal.Instant`, stored as integer seconds. The type checker keeps the list in
 * sync with `tables.ts`: a column typed as an `Instant`, or a JSON column with one inside, is an error until it is
 * listed here, and so is a listed one that isn't.
 */
import type { Tables } from "./tables";

/** Where a value's times are: the value itself (`true`), in every item of an array or in the listed fields of an object. */
export type TimestampShape =
	| true
	| readonly [TimestampShape]
	| { readonly [field: string]: TimestampShape };

export type TimestampColumns = Readonly<
	Record<string, Readonly<Record<string, TimestampShape>>>
>;

/**
 * Table → column → its {@link TimestampShape}. A table and its view are both listed.
 *
 * @example
 * ScrimPost: { createdAt: true, startsAt: true },
 * Tournament: { settings: { regClosesAt: true, bracketProgression: [{ startTime: true }] } },
 */
export const TIMESTAMP_COLUMNS: TimestampFields<Tables> = {};

/**
 * The fields of `T` that are or contain an `Instant`.
 *
 * @internal
 */
export type TimestampFields<T> = {
	[K in keyof T as [ShapeOf<T[K]>] extends [never] ? never : K]-?: ShapeOf<
		T[K]
	>;
};

type ShapeOf<T> = T extends Temporal.Instant
	? true
	: T extends ReadonlyArray<infer Item>
		? [ShapeOf<Item>] extends [never]
			? never
			: readonly [ShapeOf<Item>]
		: T extends object
			? [keyof TimestampFields<T>] extends [never]
				? never
				: TimestampFields<T>
			: never;

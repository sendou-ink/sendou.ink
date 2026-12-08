import type * as v from "valibot";

/**
 * Returns a public API route's body schema as is, but fails type checking unless what the schema parses is exactly the request body type `schema.ts` publishes for the endpoint, so the API docs can't drift from what the route accepts.
 *
 * @example
 * const bodySchema = publishedBodySchema<TournamentSeedsBody>()(
 * 	v.object({ tournamentTeamIds: v.array(id) }),
 * );
 */
export function publishedBodySchema<TBody>() {
	return <TSchema extends v.GenericSchema>(
		schema: TSchema & MatchesBody<TBody, v.InferOutput<TSchema>>,
	): TSchema => schema;
}

type MatchesBody<TBody, TParsed> =
	(<T>() => T extends Normalized<TBody> ? 1 : 2) extends <
		T,
	>() => T extends Normalized<TParsed> ? 1 : 2
		? unknown
		: {
				"schema parses a different body than the published type": TBody;
				parsed: TParsed;
			};

type Normalized<T> =
	T extends ReadonlyArray<infer Item>
		? Array<Normalized<Item>>
		: T extends object
			? { [K in keyof T]: Normalized<T[K]> }
			: T;

/**
 * Selects built and compiled by Kysely once and then only executed: building a query with
 * subqueries costs more than SQLite takes to run it, which adds up on the per-request hot paths.
 * Only for queries whose SQL never depends on the values: no variable length `in` lists, no
 * conditional `where`s and nothing read from the clock while building ("now" is a parameter). The
 * one exception is whether avatar accessories are in season (`userAvatar()` leaves its lookup out
 * otherwise): every query is compiled for both states and each run picks the current one.
 */
import type { Compilable, CompiledQuery, Simplify } from "kysely";
import {
	buildForAvatarAccessorySeason,
	isAvatarAccessorySeason,
} from "~/utils/kysely.server";
import { db } from "./sql";

const SENTINEL_MARKER_PREFIX = "__precompiled_param_";

interface PrecompiledSelect<Params, O> {
	execute(params: Params): Promise<Simplify<O>[]>;
	executeTakeFirst(params: Params): Promise<Simplify<O> | undefined>;
}

/**
 * Builds and compiles the select once with placeholders for `params`, each call then only swaps in
 * the values. Throws right away if a parameter isn't bound as one, e.g. it was inlined into the SQL,
 * transformed in JS while building or the query is not a select.
 *
 * @example
 * const findById = precompileSelect((params: { id: number }) =>
 * 	db.selectFrom("User").select("User.username").where("User.id", "=", params.id),
 * );
 * const user = await findById.executeTakeFirst({ id: 1 });
 */
export function precompileSelect<Params extends object, O>(
	build: (params: Params) => Compilable<O>,
): PrecompiledSelect<Params, O> {
	const sentinels = new Map<string, Sentinel>();
	const placeholders = new Proxy({} as Params, {
		get(_target, key) {
			if (typeof key !== "string") return undefined;

			let sentinel = sentinels.get(key);
			if (!sentinel) {
				sentinel = createSentinel(key);
				sentinels.set(key, sentinel);
			}
			return sentinel;
		},
	});

	const compileFor = (inSeason: boolean) => {
		const compiled = buildForAvatarAccessorySeason(inSeason, () =>
			build(placeholders).compile(),
		);
		return { compiled, slots: parameterSlots(compiled, sentinels) };
	};
	const inSeasonQuery = compileFor(true);
	const offSeasonQuery = compileFor(false);

	const execute = async (params: Params) => {
		const { compiled, slots } = isAvatarAccessorySeason()
			? inSeasonQuery
			: offSeasonQuery;
		const parameters = compiled.parameters.slice();
		for (const { index, key } of slots) {
			parameters[index] = (params as Record<string, unknown>)[key];
		}

		const result = await db.executeQuery<O>({
			query: compiled.query,
			queryId: compiled.queryId,
			sql: compiled.sql,
			parameters,
		});

		return result.rows as Simplify<O>[];
	};

	return {
		execute,
		async executeTakeFirst(params) {
			return (await execute(params))[0];
		},
	};
}

interface Sentinel {
	readonly key: string;
}

function createSentinel(key: string): Sentinel {
	const marker = `${SENTINEL_MARKER_PREFIX}${key}__`;

	return Object.freeze({
		key,
		toString: () => marker,
		toJSON: () => marker,
		[Symbol.toPrimitive]: () => marker,
	});
}

function parameterSlots(
	compiled: CompiledQuery,
	sentinels: Map<string, Sentinel>,
) {
	if (compiled.query.kind !== "SelectQueryNode") {
		throw new Error(
			`precompileSelect only takes selects, got ${compiled.query.kind}`,
		);
	}

	if (compiled.sql.includes(SENTINEL_MARKER_PREFIX)) {
		throw new Error(
			`precompileSelect parameter inlined into the SQL: ${compiled.sql}`,
		);
	}

	const sentinelSet = new Set<unknown>(sentinels.values());
	const slots: Array<{ index: number; key: string }> = [];
	for (const [index, parameter] of compiled.parameters.entries()) {
		if (sentinelSet.has(parameter)) {
			slots.push({ index, key: (parameter as Sentinel).key });
		} else if (String(parameter).includes(SENTINEL_MARKER_PREFIX)) {
			throw new Error(
				`precompileSelect parameter transformed while building: ${String(parameter)}`,
			);
		}
	}

	for (const key of sentinels.keys()) {
		if (!slots.some((slot) => slot.key === key)) {
			throw new Error(
				`precompileSelect parameter "${key}" is not bound as a query parameter, was it transformed while building?`,
			);
		}
	}

	return slots;
}

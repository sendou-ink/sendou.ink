import { DatabaseSync } from "node:sqlite";
import { type GeneratedAlways, Kysely, type Selectable, sql } from "kysely";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
	asTimestamp,
	type JSONColumnTypeNullable,
	jsonArrayFrom,
	jsonBuildObject,
	jsonObjectFrom,
	notTimestamp,
} from "~/utils/kysely.server";
import { NodeSqliteDialect } from "./node-sqlite-dialect";
import type { TimestampFields } from "./timestamp-columns";
import { computedTimestampsFinder } from "./timestamp-selections";

interface Settings {
	name: string;
	closesAt?: Temporal.Instant;
	brackets: Array<{ name: string; startTime?: Temporal.Instant | null }>;
}

interface TestDB {
	Event: {
		id: GeneratedAlways<number>;
		startsAt: Temporal.Instant;
		endsAt: Temporal.Instant | null;
		settings: JSONColumnTypeNullable<Settings>;
	};
	Clip: {
		id: GeneratedAlways<number>;
		eventId: number;
		/** Seconds into the event, not a time */
		startsAt: number;
		createdAt: Temporal.Instant;
	};
}

const TEST_COLUMNS: TimestampFields<{
	[Table in keyof TestDB]: Selectable<TestDB[Table]>;
}> = {
	Event: {
		startsAt: true,
		endsAt: true,
		settings: { closesAt: true, brackets: [{ startTime: true }] },
	},
	Clip: { createdAt: true },
};

const computedTimestamps = computedTimestampsFinder(TEST_COLUMNS);

const T1 = Temporal.Instant.from("2027-01-01T12:00:00Z");
const T2 = Temporal.Instant.from("2027-01-02T12:00:00Z");
const T3 = Temporal.Instant.from("2027-01-03T12:00:00Z");

const SETTINGS: Settings = {
	name: "Cup",
	closesAt: T1,
	brackets: [
		{ name: "RR", startTime: T2 },
		{ name: "SE", startTime: null },
		{ name: "Underground" },
	],
};

let sqlite: DatabaseSync;
let testDb: Kysely<TestDB>;

beforeEach(async () => {
	sqlite = new DatabaseSync(":memory:");
	sqlite.exec(`
		create table "Event" ("id" integer primary key, "startsAt" integer not null, "endsAt" integer, "settings" text);
		create table "Clip" ("id" integer primary key, "eventId" integer not null, "startsAt" integer not null, "createdAt" integer not null);
	`);
	testDb = new Kysely<TestDB>({
		dialect: new NodeSqliteDialect({
			database: sqlite,
			cacheStatements: true,
			jsonColumns: new Set(["Event.settings"]),
			computedJsonColumns: () => new Set(["nested", "nestedOne", "built"]),
			timestampColumns: TEST_COLUMNS,
			computedTimestamps,
			onUnclassifiedTimestamp: (outputName) => {
				throw new Error(`unclassified: ${outputName}`);
			},
		}),
	});

	await testDb
		.insertInto("Event")
		.values([
			{ startsAt: T1, endsAt: T3, settings: SETTINGS },
			{ startsAt: T2, endsAt: null, settings: null },
		])
		.execute();
	await testDb
		.insertInto("Clip")
		.values({ eventId: 1, startsAt: 90, createdAt: T2 })
		.execute();
});

afterEach(() => testDb.destroy());

describe("writing", () => {
	test("stores an Instant as whole seconds, rounded down", async () => {
		await testDb
			.updateTable("Event")
			.set({ endsAt: T1.add({ milliseconds: 999 }) })
			.where("Event.startsAt", "=", T1.add({ milliseconds: 1 }))
			.execute();

		expect(
			sqlite.prepare(`select "endsAt" from "Event" where "id" = 1`).get(),
		).toEqual({ endsAt: T1.epochMilliseconds / 1000 });
	});

	test("stores a JSON column's Instants as seconds", () => {
		const row = sqlite
			.prepare(`select "settings" from "Event" where "id" = 1`)
			.get();

		expect(JSON.parse(row!.settings as string)).toEqual({
			name: "Cup",
			closesAt: T1.epochMilliseconds / 1000,
			brackets: [
				{ name: "RR", startTime: T2.epochMilliseconds / 1000 },
				{ name: "SE", startTime: null },
				{ name: "Underground" },
			],
		});
	});

	test("takes an Instant in a sql template", async () => {
		const rows = await testDb
			.selectFrom("Event")
			.select("Event.id")
			.where(sql<boolean>`"Event"."startsAt" > ${T1}`)
			.execute();

		expect(rows).toEqual([{ id: 2 }]);
	});
});

describe("reading", () => {
	const eventOne = () => testDb.selectFrom("Event").where("Event.id", "=", 1);

	test("turns columns into Instants, leaving null and a same-named number of another table", async () => {
		const rows = await testDb
			.selectFrom("Event as Aliased")
			.leftJoin("Clip", "Clip.eventId", "Aliased.id")
			.select([
				"Aliased.startsAt as renamed",
				"Aliased.endsAt",
				"Clip.startsAt",
				"Clip.createdAt",
			])
			.orderBy("Aliased.id", "asc")
			.execute();

		expect(rows).toEqual([
			{ renamed: T1, endsAt: T3, startsAt: 90, createdAt: T2 },
			{ renamed: T2, endsAt: null, startsAt: null, createdAt: null },
		]);
	});

	test("turns the times inside a JSON column into Instants", async () => {
		const row = await eventOne().select("Event.settings").executeTakeFirst();

		expect(row?.settings).toEqual(SETTINGS);
	});

	test("turns returned columns into Instants", async () => {
		const rows = await testDb
			.updateTable("Event")
			.set({ endsAt: T2 })
			.where("Event.id", "=", 1)
			.returning(["endsAt", "settings"])
			.execute();

		expect(rows).toEqual([{ endsAt: T2, settings: SETTINGS }]);
	});

	test("turns computed values into Instants", async () => {
		const row = await testDb
			.selectFrom("Event")
			.select((eb) => [
				eb.fn.min("startsAt").as("min"),
				eb.fn.max("Event.endsAt").as("max"),
				eb.fn
					.coalesce(eb.fn.max("Event.endsAt"), eb.fn.max("Event.startsAt"))
					.as("coalesced"),
				eb.fn.coalesce(eb.fn.max("Event.endsAt"), eb.val(T1)).as("defaulted"),
				eb
					.case()
					.when(eb.fn.countAll(), ">", 1)
					.then(eb.fn.max("Event.startsAt"))
					.else(null)
					.end()
					.as("cased"),
				eb
					.selectFrom("Clip")
					.select((inner) => inner.fn.max("Clip.createdAt").as("createdAt"))
					.as("subquery"),
				eb.fn.countAll<number>().as("count"),
				eb(eb.fn.max("Event.startsAt"), ">", T1).as("isLater"),
			])
			.executeTakeFirst();

		expect(row).toEqual({
			min: T1,
			max: T3,
			coalesced: T3,
			defaulted: T3,
			cased: T2,
			subquery: T2,
			count: 2,
			isLater: 1,
		});
	});

	test("follows derived tables, CTEs, selectAll and compound selects", async () => {
		const rows = await testDb
			.with("Latest", (cte) =>
				cte
					.selectFrom("Event")
					.select((eb) => eb.fn.max("Event.startsAt").as("at")),
			)
			.selectFrom("Latest")
			.innerJoin(
				(eb) =>
					eb
						.selectFrom("Event")
						.selectAll("Event")
						.where("Event.id", "=", 1)
						.as("Derived"),
				(join) => join.onTrue(),
			)
			.select((eb) => [
				eb.fn.max("Latest.at").as("latest"),
				eb.fn.max("Derived.endsAt").as("derived"),
			])
			.unionAll(
				testDb
					.selectFrom("Event")
					.select([
						sql<Temporal.Instant>`null`.as("latest"),
						"Event.startsAt as derived",
					])
					.where("Event.id", "=", 2),
			)
			.execute();

		expect(rows).toEqual([
			{ latest: T2, derived: T3 },
			{ latest: null, derived: T2 },
		]);
	});

	test("turns times nested in JSON documents into Instants", async () => {
		const row = await eventOne()
			.select((eb) => [
				jsonArrayFrom(
					eb
						.selectFrom("Clip as Inner")
						.select((inner) => [
							"Inner.startsAt",
							"Inner.createdAt",
							jsonBuildObject({
								eventEndsAt: inner.ref("Event.endsAt"),
								id: inner.ref("Inner.id"),
							}).as("event"),
						])
						.whereRef("Inner.eventId", "=", "Event.id"),
				).as("nested"),
				jsonObjectFrom(
					eb
						.selectFrom("Event as Same")
						.select(["Same.startsAt"])
						.whereRef("Same.id", "=", "Event.id"),
				).as("nestedOne"),
				jsonBuildObject({
					settings: sql<Settings>`json(${eb.ref("Event.settings")})`,
				}).as("built"),
			])
			.executeTakeFirst();

		expect(row).toEqual({
			nested: [
				{ startsAt: 90, createdAt: T2, event: { eventEndsAt: T3, id: 1 } },
			],
			nestedOne: { startsAt: T1 },
			built: { settings: SETTINGS },
		});
	});

	test("reads marked expressions as they are marked", async () => {
		const row = await eventOne()
			.select([
				asTimestamp(
					sql<Temporal.Instant>`max("Event"."startsAt", "Event"."endsAt")`,
				).as("marked"),
				notTimestamp(sql<number>`"Event"."endsAt" - "Event"."startsAt"`).as(
					"seconds",
				),
			])
			.executeTakeFirst();

		expect(row).toEqual({ marked: T3, seconds: 2 * 24 * 60 * 60 });
	});

	test("doesn't take the order of a window function for its value", async () => {
		const rows = await testDb
			.selectFrom("Event")
			.select((eb) =>
				eb.fn
					.agg<number>("row_number")
					.over((over) => over.orderBy("Event.startsAt", "desc"))
					.as("position"),
			)
			.orderBy("Event.id", "asc")
			.execute();

		expect(rows).toEqual([{ position: 2 }, { position: 1 }]);
	});

	test("reads another field of a JSON column with times without a mark", async () => {
		const row = await eventOne()
			.select(sql<string>`"Event"."settings" ->> '$.name'`.as("name"))
			.executeTakeFirst();

		expect(row).toEqual({ name: "Cup" });
	});
});

describe("computedTimestampsFinder", () => {
	const unclassifiedOf = (
		build: (eventQuery: ReturnType<typeof events>) => {
			compile: () => { query: Parameters<typeof computedTimestamps>[0] };
		},
	) => computedTimestamps(build(events()).compile().query);
	const events = () => testDb.selectFrom("Event");

	test.each([
		[
			"raw SQL over a time",
			sql<number>`coalesce("Event"."endsAt", "Event"."startsAt")`,
		],
		["raw SQL with a reference", sql<number>`${sql.ref("Event.endsAt")} + 60`],
		["a time in a JSON column", sql<number>`"settings" ->> '$.closesAt'`],
		[
			"raw SQL with its own select",
			sql<number>`(select max("C"."createdAt") from "Clip" as "C")`,
		],
		[
			"a time nested in a built object",
			sql<number>`${jsonBuildObject({ end: sql`"Event"."endsAt" + 60` })}`,
		],
	])("can't classify %s", (_why, expression) => {
		const query = (eventQuery: ReturnType<typeof events>) =>
			eventQuery.select(expression.as("value"));

		expect(unclassifiedOf(query)).toEqual(new Map([["value", "unclassified"]]));
	});

	test("can't classify a time mixed with a number", () => {
		expect(
			unclassifiedOf((eventQuery) =>
				eventQuery.select((eb) =>
					eb.fn.coalesce("Event.endsAt", eb.val(0)).as("value"),
				),
			),
		).toEqual(new Map([["value", "unclassified"]]));
	});

	test("the dialect reports an unclassified column", async () => {
		await expect(
			events().select(sql<number>`"Event"."endsAt" + 60`.as("later")).execute(),
		).rejects.toThrow("unclassified: later");
	});

	test("the dialect takes a bare column in raw SQL, which SQLite knows the source of", async () => {
		const rows = await events()
			.select(sql<Temporal.Instant>`"Event"."startsAt"`.as("raw"))
			.orderBy("Event.id", "asc")
			.execute();

		expect(rows).toEqual([{ raw: T1 }, { raw: T2 }]);
	});
});

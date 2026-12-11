import { sql } from "kysely";
import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { commonUserSelect, jsonArrayFrom } from "~/utils/kysely.server";
import { precompileSelect } from "./precompiled-select";
import { db } from "./sql";

const users = UserFactory.pool();

const userWithSiblingsQuery = (params: { id: number; maxSiblingId: number }) =>
	db
		.selectFrom("User")
		.select((eb) => [
			...commonUserSelect(eb),
			jsonArrayFrom(
				eb
					.selectFrom("User as Sibling")
					.select("Sibling.id")
					.where("Sibling.id", "!=", params.id)
					.where("Sibling.id", "<=", params.maxSiblingId)
					.orderBy("Sibling.id", "asc"),
			).as("siblings"),
		])
		.where("User.id", "=", params.id);

describe("precompileSelect", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	test("returns the same rows as the query built on every call", async () => {
		const precompiled = precompileSelect(userWithSiblingsQuery);

		for (const id of users.ids()) {
			const params = { id, maxSiblingId: users.id(3) };

			expect(await precompiled.execute(params)).toEqual(
				await userWithSiblingsQuery(params).execute(),
			);
		}
	});

	test("binds a parameter used twice in every place", async () => {
		const precompiled = precompileSelect(userWithSiblingsQuery);

		const user = await precompiled.executeTakeFirst({
			id: users.id(2),
			maxSiblingId: users.id(4),
		});

		expect(user?.id).toBe(users.id(2));
		expect(user?.siblings.map((sibling) => sibling.id)).toEqual([
			users.id(1),
			users.id(3),
			users.id(4),
		]);
	});

	test("executeTakeFirst returns undefined when nothing matches", async () => {
		const precompiled = precompileSelect(userWithSiblingsQuery);

		expect(
			await precompiled.executeTakeFirst({ id: -1, maxSiblingId: 0 }),
		).toBeUndefined();
	});

	test("uses the values of each call, not the ones it was built with", async () => {
		const precompiled = precompileSelect((params: { minId: number }) =>
			db
				.selectFrom("User")
				.select("User.id")
				.where("User.id", ">=", params.minId)
				.orderBy("User.id", "asc"),
		);

		expect(await precompiled.execute({ minId: users.id(3) })).toEqual([
			{ id: users.id(3) },
			{ id: users.id(4) },
		]);
		expect(await precompiled.execute({ minId: users.id(4) })).toEqual([
			{ id: users.id(4) },
		]);
	});

	test("throws when a parameter is transformed while building, which would freeze its value", () => {
		const prefixSearch = (params: { prefix: string }) =>
			db
				.selectFrom("User")
				.select("User.id")
				.where("User.username", "like", `${params.prefix}%`);

		expect(() => precompileSelect(prefixSearch)).toThrow(
			/transformed while building/,
		);
	});

	test("throws when a parameter only decides the shape of the query", () => {
		const conditionalWhere = (params: { minId: number }) =>
			db
				.selectFrom("User")
				.select("User.id")
				.$if(params.minId > 0, (qb) => qb.where("User.id", ">=", 1));

		expect(() => precompileSelect(conditionalWhere)).toThrow(
			/not bound as a query parameter/,
		);
	});

	test("throws when a parameter is inlined into the SQL", () => {
		const literalName = (params: { name: string }) =>
			db
				.selectFrom("User")
				.select("User.id")
				.where("User.username", "=", sql.lit(String(params.name)));

		expect(() => precompileSelect(literalName)).toThrow(/inlined into the SQL/);
	});

	test("throws for a query that is not a select", () => {
		const deleteById = (params: { id: number }) =>
			// biome-ignore lint/plugin: only compiled to see it refused, never run
			db.deleteFrom("User").where("User.id", "=", params.id);

		expect(() => precompileSelect(deleteById)).toThrow(/only takes selects/);
	});
});

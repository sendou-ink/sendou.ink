import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import * as queries from "./user-season-queries";

const ARGS = { userId: 1, season: 1, mode: "SZ", stageId: 1 } as const;

const users = UserFactory.pool();

describe("userSeasonResults", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	const read = (source: string) =>
		readQuery(
			() =>
				queries.userSeasonResults(String(users.id(1)), {
					season: 1,
					page: 1,
					source,
				} as never),
			{ user: users.id(1) },
		);

	test("shows a season without sets as empty", async () => {
		expect((await read("SENDOUQ"))?.days).toEqual([]);
	});

	test("answers an unknown source with a bad request", async () => {
		const error = await read("XX").catch((thrown: Response) => thrown);

		expect((error as Response).status).toBe(400);
	});
});

describe("weaponUsage", () => {
	test("accepts the season and the stage whose id is 0", async () => {
		const usage = await readQuery(() =>
			queries.weaponUsage({ ...ARGS, season: 0, stageId: 0 }),
		);

		expect(usage).toEqual([]);
	});

	test.each([
		{ why: "a negative season", args: { season: -1 } },
		{ why: "an unknown stage", args: { stageId: 9999 } },
		{ why: "an unknown mode", args: { mode: "XX" } },
		{ why: "a missing user", args: { userId: null } },
	])("answers $why with a bad request", async ({ args }) => {
		const error = await readQuery(() =>
			queries.weaponUsage({ ...ARGS, ...args } as never),
		).catch((thrown: Response) => thrown);

		expect((error as Response).status).toBe(400);
	});
});

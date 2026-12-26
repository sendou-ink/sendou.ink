import { describe, expect, test } from "vitest";
import { readQuery } from "~/utils/Test";
import * as queries from "./user-season-queries";

const ARGS = { userId: 1, season: 1, mode: "SZ", stageId: 1 } as const;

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

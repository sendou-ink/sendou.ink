import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as VodFactory from "~/db/seed/factories/VodFactory";
import * as VodRepository from "./VodRepository.server";

const users = UserFactory.pool();

describe("findByUserId", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("returns vods for a specific user", async () => {
		await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(1) },
		});
		await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(2) },
		});
		await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(3) },
		});

		const result = await VodRepository.findByUserId(users.id(2));

		expect(result).toHaveLength(1);
	});

	test("returns empty array when user has no vods", async () => {
		await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(1) },
		});

		const result = await VodRepository.findByUserId(users.id(2));

		expect(result).toHaveLength(0);
	});

	test("respects the limit parameter", async () => {
		await VodFactory.createMany(3, {
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(1) },
		});

		const result = await VodRepository.findByUserId(users.id(1), 2);

		expect(result).toHaveLength(2);
	});
});

describe("findVods", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("filters by weapon", async () => {
		const vod = await VodFactory.create({
			submitterUserId: users.id(1),
			matches: [{ mode: "TW", stageId: 0, startsAt: "0:00", weapons: [1000] }],
		});
		await VodFactory.create({
			submitterUserId: users.id(1),
			matches: [{ mode: "TW", stageId: 0, startsAt: "0:00", weapons: [2000] }],
		});

		const result = await VodRepository.findVods({ weapon: 1000 });

		expect(result.length).toBeGreaterThan(0);
		expect(result.some((otherVod) => otherVod.id === vod.id)).toBe(true);
	});

	test("filters by mode", async () => {
		for (const mode of ["TW", "SZ", "TC"] as const) {
			await VodFactory.create({
				submitterUserId: users.id(1),
				matches: [{ mode, stageId: 0, startsAt: "0:00", weapons: [0] }],
			});
		}

		const result = await VodRepository.findVods({ mode: "SZ" });

		expect(result).toHaveLength(1);
	});

	test("filters by stageId", async () => {
		for (const stageId of [0, 1, 2] as const) {
			await VodFactory.create({
				submitterUserId: users.id(1),
				matches: [{ mode: "TW", stageId, startsAt: "0:00", weapons: [0] }],
			});
		}

		const result = await VodRepository.findVods({ stageId: 1 });

		expect(result).toHaveLength(1);
	});

	test("filters by weapon id 0", async () => {
		for (const weapon of [0, 10] as const) {
			await VodFactory.create({
				submitterUserId: users.id(1),
				matches: [
					{ mode: "TW", stageId: 1, startsAt: "0:00", weapons: [weapon] },
				],
			});
		}

		const result = await VodRepository.findVods({ weapon: 0 });

		expect(result).toHaveLength(1);
	});

	test("filters by stage id 0", async () => {
		for (const stageId of [0, 1] as const) {
			await VodFactory.create({
				submitterUserId: users.id(1),
				matches: [{ mode: "TW", stageId, startsAt: "0:00", weapons: [10] }],
			});
		}

		const result = await VodRepository.findVods({ stageId: 0 });

		expect(result).toHaveLength(1);
	});

	test("returns the vod's full weapon list with the filtered weapon first", async () => {
		await VodFactory.create({
			submitterUserId: users.id(1),
			matches: [
				{ mode: "TW", stageId: 1, startsAt: "0:00", weapons: [10, 20, 30] },
				{ mode: "SZ", stageId: 2, startsAt: "5:00", weapons: [0] },
			],
		});

		const [result] = await VodRepository.findVods({ weapon: 0 });

		expect(result.weapons).toHaveLength(4);
		expect(result.weapons[0]).toBe(0);
	});

	test("a match without players adds nothing to the weapon list", async () => {
		await VodFactory.create({
			submitterUserId: users.id(1),
			matches: [
				{ mode: "TW", stageId: 1, startsAt: "0:00", weapons: [10] },
				{ mode: "SZ", stageId: 2, startsAt: "5:00", weapons: [] },
			],
		});

		const [result] = await VodRepository.findVods({});
		const vod = await VodRepository.findVodById(result.id);

		expect(result.weapons).toEqual([10]);
		expect(vod?.matches.map((match) => match.weapons)).toEqual([[10], []]);
	});

	test("alt skin of the filtered weapon leads the list", async () => {
		await VodFactory.create({
			submitterUserId: users.id(1),
			matches: [
				{ mode: "TW", stageId: 1, startsAt: "0:00", weapons: [10, 45] },
			],
		});

		const [result] = await VodRepository.findVods({ weapon: 40 });

		expect(result.weapons).toHaveLength(2);
		expect(result.weapons[0]).toBe(45);
	});

	test("filters by type", async () => {
		for (const type of ["TOURNAMENT", "CAST", "SCRIM"] as const) {
			await VodFactory.create({ submitterUserId: users.id(1), type });
		}

		const result = await VodRepository.findVods({ type: "CAST" });

		expect(result).toHaveLength(1);
	});

	test("returns all vods when no filters provided", async () => {
		await VodFactory.createMany(3, { submitterUserId: users.id(1) });

		const result = await VodRepository.findVods({});

		expect(result).toHaveLength(3);
	});

	test("respects limit parameter", async () => {
		await VodFactory.createMany(3, { submitterUserId: users.id(1) });

		const result = await VodRepository.findVods({ limit: 2 });

		expect(result).toHaveLength(2);
	});

	test("resolves the pov from a user", async () => {
		await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(2) },
			matches: [
				{ mode: "TW", stageId: 0, startsAt: "0:00", weapons: [0, 10] },
				{ mode: "SZ", stageId: 1, startsAt: "5:00", weapons: [20] },
			],
		});

		const [result] = await VodRepository.findVods({});

		expect(result.pov).toMatchObject({ id: users.id(2) });
	});

	test("resolves the pov from a player name", async () => {
		await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "NAME", name: "PlayerName" },
		});

		const [result] = await VodRepository.findVods({});

		expect(result.pov).toBe("PlayerName");
	});

	test("agrees with findVodById on the pov", async () => {
		const vod = await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(3) },
		});

		const [listed] = await VodRepository.findVods({});
		const single = await VodRepository.findVodById(vod.id);

		expect(listed.pov).toEqual(single?.pov);
	});
});

describe("countVods", () => {
	beforeEach(async () => {
		await users.create(5);
		await seedVodsOfEveryFilter();
	});

	test.each([
		["by weapon", () => ({ weapon: 1000 as const }), 2],
		["by mode", () => ({ mode: "SZ" as const }), 2],
		["by stageId", () => ({ stageId: 1 as const }), 2],
		["by weapon id 0", () => ({ weapon: 0 as const }), 1],
		["by stage id 0", () => ({ stageId: 0 as const }), 1],
		["by type", () => ({ type: "CAST" as const }), 1],
		[
			"by type and mode",
			() => ({ type: "CAST" as const, mode: "SZ" as const }),
			1,
		],
		[
			"by type and weapon",
			() => ({ type: "CAST" as const, weapon: 1000 as const }),
			1,
		],
		[
			"by user ignoring type",
			() => ({ type: "CAST" as const, userId: users.id(1) }),
			1,
		],
		["by user", () => ({ userId: users.id(1) }), 1],
		["without filters", () => ({}), 3],
	])(
		"agrees with the rows findVods returns (%s)",
		async (_why, filters, expected) => {
			const rows = await VodRepository.findVods({ ...filters(), limit: 100 });
			const count = await VodRepository.countVods(filters());

			expect(rows).toHaveLength(expected);
			expect(count).toBe(rows.length);
		},
	);
});

describe("findVodById", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("returns null when vod doesn't exist", async () => {
		const result = await VodRepository.findVodById(999);

		expect(result).toBeNull();
	});

	test("correctly resolves pov from user", async () => {
		const vod = await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(1) },
		});

		const result = await VodRepository.findVodById(vod.id);

		expect(result).not.toBeNull();
		expect(result?.pov).toBeDefined();
		expect(typeof result?.pov).not.toBe("string");
	});

	test("correctly resolves pov from player name", async () => {
		const vod = await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "NAME", name: "PlayerName" },
		});

		const result = await VodRepository.findVodById(vod.id);

		expect(result).not.toBeNull();
		expect(result?.pov).toBe("PlayerName");
	});
});

describe("insert", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("inserts vod with all metadata", async () => {
		const result = await VodRepository.insert({
			title: "Complete VOD",
			youtubeUrl: "https://www.youtube.com/watch?v=abc123",
			date: {
				day: 15,
				month: 5,
				year: 2024,
			},
			matches: [
				{
					mode: "TW",
					stageId: 0,
					startsAt: "0:00",
					weapons: [0, 10, 20],
				},
			],
			type: "TOURNAMENT",
			pov: { type: "USER", userId: users.id(1) },
			submitterUserId: users.id(1),
		});

		const vod = await VodRepository.findVodById(result.id);

		expect(vod).not.toBeNull();
		expect(vod?.title).toBe("Complete VOD");
		expect(vod?.youtubeId).toBe("abc123");
		expect(vod?.type).toBe("TOURNAMENT");
		expect(vod?.matches).toHaveLength(1);
		expect(vod?.matches[0].weapons).toHaveLength(3);
	});

	test("extracts YouTube ID from URL correctly", async () => {
		const { id } = await VodRepository.insert({
			title: "Test VOD",
			youtubeUrl: "https://www.youtube.com/watch?v=test1",
			date: {
				day: 1,
				month: 0,
				year: 2024,
			},
			matches: [],
			type: "TOURNAMENT",
			submitterUserId: users.id(1),
		});

		const result = await VodRepository.findVodById(id);

		expect(result?.youtubeId).toBe("test1");
	});

	test("handles NAME type pov", async () => {
		const result = await VodRepository.insert({
			title: "Test VOD",
			youtubeUrl: "https://www.youtube.com/watch?v=test123",
			date: {
				day: 1,
				month: 0,
				year: 2024,
			},
			matches: [
				{
					mode: "TW",
					stageId: 0,
					startsAt: "0:00",
					weapons: [0],
				},
			],
			type: "TOURNAMENT",
			pov: { type: "NAME", name: "TestPlayer" },
			submitterUserId: users.id(1),
		});

		const vod = await VodRepository.findVodById(result.id);

		expect(vod?.pov).toBe("TestPlayer");
	});

	test("handles USER type pov", async () => {
		const result = await VodRepository.insert({
			title: "Test VOD",
			youtubeUrl: "https://www.youtube.com/watch?v=test123",
			date: {
				day: 1,
				month: 0,
				year: 2024,
			},
			matches: [
				{
					mode: "TW",
					stageId: 0,
					startsAt: "0:00",
					weapons: [0],
				},
			],
			type: "TOURNAMENT",
			pov: { type: "USER", userId: users.id(1) },
			submitterUserId: users.id(1),
		});

		const vod = await VodRepository.findVodById(result.id);

		expect(vod?.pov).toBeDefined();
		expect(typeof vod?.pov).not.toBe("string");
	});
});

describe("update", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("updates vod metadata", async () => {
		const vod = await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(1) },
		});

		await VodRepository.update({
			id: vod.id,
			title: "Updated Title",
			youtubeUrl: "https://www.youtube.com/watch?v=updated123",
			date: {
				day: 1,
				month: 0,
				year: 2024,
			},
			matches: [
				{
					mode: "SZ",
					stageId: 5,
					startsAt: "0:00",
					weapons: [50],
				},
			],
			type: "CAST",
			pov: { type: "USER", userId: users.id(2) },
		});

		const result = await VodRepository.findVodById(vod.id);

		expect(result?.title).toBe("Updated Title");
		expect(result?.youtubeId).toBe("updated123");
		expect(result?.type).toBe("CAST");
	});

	test("edit by another user with edit rights does not reassign the vod's submitter", async () => {
		const vod = await VodFactory.create({
			submitterUserId: users.id(1),
			pov: { type: "USER", userId: users.id(2) },
		});

		await VodRepository.update({
			id: vod.id,
			title: "Fixed timestamp",
			youtubeUrl: "https://www.youtube.com/watch?v=test123",
			date: {
				day: 1,
				month: 0,
				year: 2024,
			},
			matches: [
				{
					mode: "SZ",
					stageId: 5,
					startsAt: "0:05",
					weapons: [50],
				},
			],
			type: "TOURNAMENT",
			pov: { type: "USER", userId: users.id(2) },
		});

		const result = await VodRepository.findVodById(vod.id);

		expect(result?.submitterUserId).toBe(users.id(1));
	});

	test("deletes and recreates matches", async () => {
		const vod = await VodFactory.create({
			submitterUserId: users.id(1),
			matches: [
				{ mode: "TW", stageId: 0, startsAt: "0:00", weapons: [0] },
				{ mode: "SZ", stageId: 1, startsAt: "5:00", weapons: [10] },
			],
		});

		await VodRepository.update({
			id: vod.id,
			title: "Test VOD",
			youtubeUrl: "https://www.youtube.com/watch?v=test123",
			date: {
				day: 1,
				month: 0,
				year: 2024,
			},
			matches: [
				{
					mode: "TC",
					stageId: 2,
					startsAt: "0:00",
					weapons: [20],
				},
			],
			type: "TOURNAMENT",
			pov: { type: "USER", userId: users.id(1) },
		});

		const result = await VodRepository.findVodById(vod.id);

		expect(result?.matches).toHaveLength(1);
		expect(result?.matches[0].mode).toBe("TC");
	});
});

describe("deleteById", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("deletes vod by id", async () => {
		const vod = await VodFactory.create({ submitterUserId: users.id(1) });

		await VodRepository.deleteById(vod.id);

		const result = await VodRepository.findVodById(vod.id);
		expect(result).toBeNull();
	});

	test("only deletes the specified vod", async () => {
		const [firstVod, secondVod] = await VodFactory.createMany(2, {
			submitterUserId: users.id(1),
		});

		await VodRepository.deleteById(firstVod.id);

		const firstResult = await VodRepository.findVodById(firstVod.id);
		const secondResult = await VodRepository.findVodById(secondVod.id);

		expect(firstResult).toBeNull();
		expect(secondResult).not.toBeNull();
	});
});

/** One vod per `countVods` filter case, each matching some of the filters but never all of them. */
async function seedVodsOfEveryFilter() {
	await VodFactory.create({
		submitterUserId: users.id(1),
		type: "TOURNAMENT",
		pov: { type: "USER", userId: users.id(1) },
		matches: [{ mode: "SZ", stageId: 1, startsAt: "0:00", weapons: [1000] }],
	});
	await VodFactory.create({
		submitterUserId: users.id(1),
		type: "CAST",
		matches: [
			{ mode: "SZ", stageId: 2, startsAt: "0:00", weapons: [2000] },
			{ mode: "TC", stageId: 1, startsAt: "5:00", weapons: [1000] },
		],
	});
	await VodFactory.create({
		submitterUserId: users.id(2),
		type: "SCRIM",
		pov: { type: "USER", userId: users.id(2) },
		matches: [{ mode: "TC", stageId: 0, startsAt: "0:00", weapons: [0] }],
	});
}

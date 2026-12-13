import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { UserMapModePreferences } from "~/db/tables-json";
import { withUserId } from "~/utils/Test";
import { BANNED_MAPS } from "./banned-maps";
import * as MatchProfileRepository from "./MatchProfileRepository.server";

const users = UserFactory.pool();

const PREFERENCES: UserMapModePreferences = {
	modes: [{ mode: "SZ", preference: "PREFER" }],
	pool: [{ mode: "SZ", stages: [1, 2, 3, 4] }],
};

const OTHER_PREFERENCES: UserMapModePreferences = {
	modes: [{ mode: "SZ", preference: "PREFER" }],
	pool: [{ mode: "SZ", stages: [5, 6, 7, 8] }],
};

const updateProfile = (
	args: Partial<
		Parameters<typeof MatchProfileRepository.updateOwnMatchProfile>[0]
	> = {},
) =>
	withUserId(users.id(1), () =>
		MatchProfileRepository.updateOwnMatchProfile({
			mapModePreferences: PREFERENCES,
			vc: "NO",
			languages: [],
			weaponPool: [],
			...args,
		}),
	);

describe("updateOwnMatchProfile", () => {
	beforeEach(async () => {
		await users.create(1, null, {
			matchProfile: { mapModePreferences: PREFERENCES },
		});
	});

	test("reports no change when nothing matchmaking-relevant changed", async () => {
		const result = await updateProfile({ vc: "YES", languages: ["en"] });

		expect(result.mapModePreferencesChanged).toBe(false);
	});

	test("detects a map/mode preferences change", async () => {
		const result = await updateProfile({
			mapModePreferences: OTHER_PREFERENCES,
		});

		expect(result.mapModePreferencesChanged).toBe(true);
	});

	test("reports no change when only banned stages were dropped from the stored pool", async () => {
		const bannedStage = BANNED_MAPS.TC[0];
		await UserFactory.grant(users.id(1), {
			matchProfile: {
				mapModePreferences: {
					...PREFERENCES,
					pool: [{ mode: "TC", stages: [1, 2, bannedStage] }],
				},
			},
		});

		const result = await updateProfile({
			mapModePreferences: {
				...PREFERENCES,
				pool: [{ mode: "TC", stages: [1, 2] }],
			},
		});

		expect(result.mapModePreferencesChanged).toBe(false);
	});

	test("leaves avoiding Splattercolor Screen as it is", async () => {
		await UserFactory.grant(users.id(1), { noScreen: "ENABLED" });

		await updateProfile({ vc: "YES" });

		expect(await noScreenOf(users.id(1))).toEqual({
			noScreen: 0,
			noScreenNew: 1,
		});
	});
});

describe("enableOwnNoScreen", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	const enable = () =>
		withUserId(users.id(1), () => MatchProfileRepository.enableOwnNoScreen());

	test("enables the setting", async () => {
		await enable();

		expect(await noScreenOf(users.id(1))).toEqual({
			noScreen: 0,
			noScreenNew: 1,
		});
	});

	test("leaves the old setting it replaces as it is", async () => {
		await UserFactory.grant(users.id(1), { noScreen: "OLD" });

		await enable();

		expect(await noScreenOf(users.id(1))).toEqual({
			noScreen: 1,
			noScreenNew: 1,
		});
	});
});

describe("disableNoScreenByUserId", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test.each([
		{ why: "the setting", noScreen: "ENABLED" as const },
		{ why: "the old setting", noScreen: "OLD" as const },
	])("turns off avoiding by $why", async ({ noScreen }) => {
		await UserFactory.grant(users.id(1), { noScreen });

		const wasOn = await MatchProfileRepository.disableNoScreenByUserId(
			users.id(1),
		);

		expect(wasOn).toBe(true);
		expect(await noScreenOf(users.id(1))).toEqual({
			noScreen: 0,
			noScreenNew: 0,
		});
	});

	test("reports a user who did not have it on", async () => {
		expect(
			await MatchProfileRepository.disableNoScreenByUserId(users.id(1)),
		).toBe(false);
	});
});

describe("findAllOldNoScreenUserIds", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	test("finds those avoiding only by the old setting", async () => {
		await UserFactory.grant(users.id(1), { noScreen: "OLD" });
		await UserFactory.grant(users.id(2), { noScreen: "ENABLED" });
		await UserFactory.grant(users.id(3), { noScreen: "OLD" });
		await withUserId(users.id(3), () =>
			MatchProfileRepository.enableOwnNoScreen(),
		);

		expect(await MatchProfileRepository.findAllOldNoScreenUserIds()).toEqual([
			users.id(1),
		]);
	});
});

describe("hasNoScreenByUserId", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("counts both the setting and the old one it replaces", async () => {
		await UserFactory.grant(users.id(1), { noScreen: "ENABLED" });
		await UserFactory.grant(users.id(2), { noScreen: "OLD" });

		expect(await MatchProfileRepository.hasNoScreenByUserId(users.id(1))).toBe(
			true,
		);
		expect(await MatchProfileRepository.hasNoScreenByUserId(users.id(2))).toBe(
			true,
		);
		expect(await MatchProfileRepository.hasNoScreenByUserId(users.id(3))).toBe(
			false,
		);
	});
});

async function noScreenOf(userId: number) {
	const { noScreen, noScreenNew } =
		await MatchProfileRepository.findSettingsByUserId(userId);

	return { noScreen, noScreenNew };
}

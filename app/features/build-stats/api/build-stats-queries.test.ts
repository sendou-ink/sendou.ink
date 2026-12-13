import { beforeEach, describe, expect, test } from "vitest";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type {
	BuildAbilitiesTuple,
	MainWeaponId,
} from "~/modules/in-game-lists/types";
import { readQuery } from "~/utils/Test";
import * as queries from "./build-stats-queries";

const SPLATTERSHOT: MainWeaponId = 40;
const SPLATTERSHOT_JR: MainWeaponId = 10;

const ABILITY_DOUBLER_ABILITIES: BuildAbilitiesTuple = [
	["ISM", "ISM", "ISM", "ISM"],
	["AD", "SSU", "SSU", "SSU"],
	["SJ", "ISM", "ISM", "ISM"],
];

const users = UserFactory.pool();

describe("weaponAbilityStats", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("counts an Ability Doubler build as one build", async () => {
		await BuildFactory.create({
			ownerId: users.id(1),
			weaponSplIds: [SPLATTERSHOT],
			abilities: ABILITY_DOUBLER_ABILITIES,
		});
		await BuildFactory.create({
			ownerId: users.id(2),
			weaponSplIds: [SPLATTERSHOT_JR],
		});

		const data = await readQuery(() =>
			queries.weaponAbilityStats("splattershot", null),
		);

		expect(data.stats.weaponBuildsCount).toBe(1);
	});

	test("reads a date the filter doesn't offer as no date selected", async () => {
		await BuildFactory.create({
			ownerId: users.id(1),
			weaponSplIds: [SPLATTERSHOT],
		});

		const unselected = await readQuery(() =>
			queries.weaponAbilityStats("splattershot", null),
		);
		const unknown = await readQuery(() =>
			queries.weaponAbilityStats("splattershot", "1999-01-01" as never),
		);

		expect(unknown.date).toBe(unselected.date);
		expect(unknown.stats).toEqual(unselected.stats);
	});
});

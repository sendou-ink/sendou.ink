import type * as v from "valibot";
import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as XRankPlacementFactory from "~/db/seed/factories/XRankPlacementFactory";
import { SPLATOON_3_XP_BADGE_VALUES } from "~/features/badges/badges-constants";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { wrappedAction } from "~/utils/Test";
import * as XRankPlacementRepository from "../XRankPlacementRepository.server";
import { action } from "./xsearch.player.$id.server";

const unlinkAction = wrappedAction<v.GenericSchema<Record<string, never>>>({
	action,
});

const SPLATTERSHOT = 40 as MainWeaponId;

const users = UserFactory.pool();
const linkedUserId = () => users.id(1);

describe("action", () => {
	beforeEach(async () => {
		await users.create(1);
		await BadgeFactory.createMany(SPLATOON_3_XP_BADGE_VALUES.length, (i) => ({
			code: String(SPLATOON_3_XP_BADGE_VALUES[i]),
		}));
	});

	test("removes the top 500 mark from the unlinked user's builds", async () => {
		await XRankPlacementFactory.create({
			playerUserId: linkedUserId(),
			weaponSplId: SPLATTERSHOT,
			rank: 1,
		});
		await BuildFactory.create({
			ownerId: linkedUserId(),
			weaponSplIds: [SPLATTERSHOT],
		});
		const [placement] = await XRankPlacementRepository.findPlacementsByUserId(
			linkedUserId(),
		);

		await unlinkAction(
			{},
			{ user: linkedUserId(), params: { id: String(placement.playerId) } },
		);

		const [build] = await BuildRepository.findAllByUserId(linkedUserId());
		expect(build.weapons[0].isTop500).toBe(0);
	});
});

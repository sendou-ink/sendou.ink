import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as XRankPlacementFactory from "~/db/seed/factories/XRankPlacementFactory";
import { SPLATOON_3_XP_BADGE_VALUES } from "~/features/badges/badges-constants";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import {
	assertResponseErrored,
	callMutationAnswer,
	withNoUser,
} from "~/utils/Test";
import * as XRankPlacementRepository from "../XRankPlacementRepository.server";
import * as mutations from "./top-search-mutations";

const SPLATTERSHOT = 40 as MainWeaponId;

const users = UserFactory.pool();
const linkedUserId = () => users.id(1);
const otherUserId = () => users.id(2);

const unlinkPlayer = (playerId: number, userId: number) =>
	callMutationAnswer(() => mutations.unlinkPlayer(playerId), { user: userId });

describe("unlinkPlayer", () => {
	beforeEach(async () => {
		UserCardRepository.clearUserCardCache();
		await users.create(2);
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

		await unlinkPlayer(placement.playerId, linkedUserId());

		const [build] = await BuildRepository.findAllByUserId(linkedUserId());
		expect(build.weapons[0].isTop500).toBe(0);
	});

	test("removes the verified XP from the user's card right away", async () => {
		await XRankPlacementFactory.create(
			{ playerUserId: linkedUserId() },
			{ refreshPeakXp: true },
		);
		const cardStatTypes = async () => {
			const { userCards } = await withNoUser(() =>
				UserCardRepository.findAllByUserIdsCached({
					userIds: [linkedUserId()],
				}),
			);

			return userCards[linkedUserId()]?.stats.map((stat) => stat.type);
		};
		const statTypesBefore = await cardStatTypes();
		const [placement] = await XRankPlacementRepository.findPlacementsByUserId(
			linkedUserId(),
		);

		await unlinkPlayer(placement.playerId, linkedUserId());

		expect(statTypesBefore).toContain("XP");
		expect(await cardStatTypes()).not.toContain("XP");
	});

	test("rejects unlinking a player linked to someone else", async () => {
		await XRankPlacementFactory.create({ playerUserId: linkedUserId() });
		const [placement] = await XRankPlacementRepository.findPlacementsByUserId(
			linkedUserId(),
		);

		const answer = await unlinkPlayer(placement.playerId, otherUserId());

		assertResponseErrored(
			answer as Response,
			"This player is not linked to you",
		);
		expect(
			await XRankPlacementRepository.findPlacementsByUserId(linkedUserId()),
		).toHaveLength(1);
	});
});

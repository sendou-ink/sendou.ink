import { beforeEach, describe, expect, test } from "vitest";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQGroupLikeFactory from "~/db/seed/factories/SQGroupLikeFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import {
	refreshSendouQInstance,
	SendouQ,
} from "~/features/sendouq/core/SendouQ.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { wrappedAction } from "~/utils/Test";
import type { settingsActionSchema } from "../settings-schemas.server";
import { action } from "./settings.server";

const OLD_WEAPON_ID: MainWeaponId = 0;
const NEW_WEAPON_ID: MainWeaponId = 40;

const settingsAction = wrappedAction<typeof settingsActionSchema>({
	action,
	isJsonSubmission: true,
});

const users = UserFactory.pool();

const actorId = () => users.id(1);

const updateWeaponPool = (weaponId: MainWeaponId) =>
	settingsAction(
		{
			_action: "UPDATE_MATCH_PROFILE",
			mapModePreferences: { modes: [], pool: [] },
			weaponPool: [{ id: weaponId, isFavorite: false }],
			vc: "NO",
			languages: [],
		},
		{ user: actorId() },
	);

const ownWeaponsInQueue = () =>
	SendouQ.findOwnGroup(actorId())
		?.members.find((member) => member.id === actorId())
		?.weapons?.map((weapon) => weapon.weaponSplId);

describe("settings action: UPDATE_MATCH_PROFILE", () => {
	beforeEach(async () => {
		await users.create(1, null, {
			matchProfile: { weaponPool: [{ id: OLD_WEAPON_ID, isFavorite: false }] },
		});
	});

	test("a new weapon pool is shown to the queue right away", async () => {
		await SQGroupFactory.create({ memberUserIds: [actorId()] });
		await refreshSendouQInstance();

		await updateWeaponPool(NEW_WEAPON_ID);

		expect(ownWeaponsInQueue()).toEqual([NEW_WEAPON_ID]);
	});

	test("updates the weapon pool of a user who is not queueing", async () => {
		await updateWeaponPool(NEW_WEAPON_ID);

		const weaponPool = await MatchProfileRepository.findWeaponPoolByUserId(
			actorId(),
		);
		expect(weaponPool.map((weapon) => weapon.weaponSplId)).toEqual([
			NEW_WEAPON_ID,
		]);
	});
});

const enableNoScreen = () =>
	settingsAction({ _action: "ENABLE_NO_SCREEN" }, { user: actorId() });

const ownGroupNoScreenAsSeenBy = (viewerId: number) =>
	SendouQ.lookingGroups(viewerId)[0]?.noScreen;

describe("settings action: ENABLE_NO_SCREEN", () => {
	beforeEach(async () => {
		await users.create(8);
	});

	test("enables the setting, leaving the old one it replaces alone", async () => {
		await enableNoScreen();

		const settings = await MatchProfileRepository.findSettingsByUserId(
			actorId(),
		);
		expect(settings.noScreenNew).toBe(1);
		expect(settings.noScreen).toBe(0);
	});

	test("the queue sees the group avoiding it right away", async () => {
		await SQGroupFactory.create({
			memberUserIds: [users.id(1), users.id(2), users.id(3), users.id(4)],
		});
		await SQGroupFactory.create({
			memberUserIds: [users.id(5), users.id(6), users.id(7), users.id(8)],
		});
		await refreshSendouQInstance();

		await enableNoScreen();

		expect(ownGroupNoScreenAsSeenBy(users.id(5))).toBe(true);
	});

	test("leaves pending challenges in place", async () => {
		const ownGroup = await SQGroupFactory.create({
			memberUserIds: [users.id(1), users.id(2), users.id(3), users.id(4)],
		});
		const otherGroup = await SQGroupFactory.create({
			memberUserIds: [users.id(5), users.id(6), users.id(7), users.id(8)],
		});
		await SQGroupLikeFactory.create({
			likerGroupId: otherGroup.id,
			targetGroupId: ownGroup.id,
			createdByUserId: users.id(5),
		});
		await refreshSendouQInstance();

		await enableNoScreen();

		const likes = await SQGroupRepository.findAllLikesByGroupId(ownGroup.id);
		expect(likes.received).toHaveLength(1);
	});
});

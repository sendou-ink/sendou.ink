import { expect, test } from "vitest";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import {
	mainWeaponIds,
	SPLATTERCOLOR_SCREEN_ID,
} from "~/modules/in-game-lists/weapon-ids";
import { SPLATTERCOLOR_SCREEN_WEAPON_IDS } from "./match-profile-constants";

test("SPLATTERCOLOR_SCREEN_WEAPON_IDS lists every weapon whose kit has Splattercolor Screen", () => {
	expect(SPLATTERCOLOR_SCREEN_WEAPON_IDS).toEqual(
		mainWeaponIds.filter(
			(weaponId) =>
				mainWeaponParams(weaponId).specialWeaponId === SPLATTERCOLOR_SCREEN_ID,
		),
	);
});

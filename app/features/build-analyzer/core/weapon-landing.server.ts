import * as R from "remeda";
import { getUser } from "~/features/auth/core/user.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import {
	canonicalWeaponSplId,
	mainWeaponIds,
	weaponIdToType,
} from "~/modules/in-game-lists/weapon-ids";
import { mainWeaponParams } from "./utils";

/** Loader data for `<WeaponLanding />`: every weapon (alt skins excluded) with its kit, plus the logged in user's weapon pool. */
export async function weaponLandingData() {
	return {
		weapons: landingWeapons(),
		weaponPoolIds: await viewerWeaponPoolIds(),
	};
}

/** Every weapon `<WeaponLanding />` lists (alt skins excluded) with its kit, the same for everyone. */
export function landingWeapons() {
	return mainWeaponIds
		.filter((weaponId) => weaponIdToType(weaponId) !== "ALT_SKIN")
		.map((weaponId) => {
			const { subWeaponId, specialWeaponId } = mainWeaponParams(weaponId);

			return { id: weaponId, subWeaponId, specialWeaponId };
		});
}

/** The logged in user's weapon pool as canonical weapon ids, empty when logged out. */
export async function viewerWeaponPoolIds() {
	const user = getUser();
	if (!user) return [];

	const weaponPool = await MatchProfileRepository.findWeaponPoolByUserId(
		user.id,
	);

	return R.unique(
		weaponPool.map((weapon) => canonicalWeaponSplId(weapon.weaponSplId)),
	);
}

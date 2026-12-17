import * as v from "valibot";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { numericEnum } from "~/utils/schema";

const MAX_RECENT_WEAPONS = 5;

/** @internal */
export const recentWeaponsPersisted = PersistedState.define({
	key: "command-palette-recent-weapons",
	storage: "local",
	schema: v.array(numericEnum(mainWeaponIds)),
	default: [],
});

export function useRecentWeapons(): MainWeaponId[] {
	const [recentWeapons] = usePersistedState(recentWeaponsPersisted);

	return recentWeapons;
}

export function saveRecentWeapon(weaponId: MainWeaponId) {
	PersistedState.write(
		recentWeaponsPersisted,
		PersistedState.prependToRecentList(
			PersistedState.read(recentWeaponsPersisted),
			weaponId,
			MAX_RECENT_WEAPONS,
		),
	);
}

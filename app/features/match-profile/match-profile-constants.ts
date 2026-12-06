import type { MainWeaponId } from "~/modules/in-game-lists/types";

export const MATCH_PROFILE_WEAPON_POOL_MAX_SIZE = 4;

export const AMOUNT_OF_MAPS_IN_POOL_PER_MODE = 7;

/** Anchor of the rules about matches where Splattercolor Screen is banned, on the SendouQ rules page. */
export const NO_SCREEN_RULES_ID = "splattercolor-screen";

/** Every weapon whose kit has Splattercolor Screen, so the ones banned for a player avoiding it. Listed here as the weapon params are too heavy for where it is shown, a test keeps it in sync with them. */
export const SPLATTERCOLOR_SCREEN_WEAPON_IDS: MainWeaponId[] = [
	32, 51, 401, 1031, 3012, 4021, 5032, 6021,
];

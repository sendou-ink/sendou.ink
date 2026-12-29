import { publicCacheControl } from "~/utils/cache-control";
import type { DamageType, TenacityPlayerDeficit } from "./analyzer-types";

/** The weapons' kits only change with a deploy: a client or the CDN may keep them for an hour. */
export const WEAPON_KITS_CACHE_CONTROL = publicCacheControl({ hours: 1 });

/** Opponent's remaining points when Last-Ditch Effort starts ramping up in ranked modes. */
export const LDE_START_POINTS = 50;

/** Opponent's remaining points when Last-Ditch Effort reaches its maximum. */
const LDE_MAX_POINTS = 30;

const MAX_LDE_INTENSITY = LDE_START_POINTS - LDE_MAX_POINTS + 1;

/** Intensity standing for the clock based activation, which always grants the maximum boost. */
export const LDE_CLOCK_INTENSITY = MAX_LDE_INTENSITY + 1;

/** Every ability point total reachable by some main/sub slot combination, ascending. */
export function possibleApValues() {
	const uniqueValues = new Set<number>();

	for (let i = 0; i < 4; i++) {
		for (let j = 0; j < 10; j++) {
			uniqueValues.add(i * 10 + j * 3);
		}
	}

	return Array.from(uniqueValues).sort((a, b) => a - b);
}

export const DAMAGE_TYPE = [
	"TURRET_MAX",
	"TURRET_MIN",
	"NORMAL_MAX_FULL_CHARGE", // Hydra Splatling goes from 32 to 40 dmg when fully charged
	"NORMAL_MAX",
	"NORMAL_MIN",
	"DIRECT",
	"DIRECT_MIN",
	"DIRECT_MAX",
	"DIRECT_SECONDARY_MIN",
	"DIRECT_SECONDARY_MAX",
	"FULL_CHARGE",
	"MAX_CHARGE",
	"TAP_SHOT",
	"DISTANCE",
	"DISTANCE_JUMP",
	"SPLASH",
	"WAVE",
	"BOMB_DIRECT",
	"BOMB_NORMAL",
	"SPLATANA_VERTICAL",
	"SPLATANA_VERTICAL_DIRECT",
	"SPLATANA_HORIZONTAL",
	"SPLATANA_HORIZONTAL_DIRECT",
	"SPLASH_MIN",
	"SPLASH_MAX",
	"SPLASH_VERTICAL_MIN",
	"SPLASH_VERTICAL_MAX",
	"SPLASH_HORIZONTAL_MIN",
	"SPLASH_HORIZONTAL_MAX",
	"ROLL_OVER",
	"SPECIAL_MAX_CHARGE",
	"SPECIAL_MIN_CHARGE",
	"SPECIAL_INHALE",
	"SPECIAL_THROW_DIRECT",
	"SPECIAL_THROW",
	"SPECIAL_SWING",
	"SPECIAL_CANNON",
	"SPECIAL_BULLET_MAX",
	"SPECIAL_BULLET_MIN",
	"SPECIAL_SPLASH_MAX",
	"SPECIAL_SPLASH_MIN",
	"SPECIAL_BUMP",
	"SPECIAL_JUMP",
	"SPECIAL_TICK",
	"SECONDARY_MODE_MAX",
	"SECONDARY_MODE_MIN",
	"COMBO",
] as const;

export const damageTypeToWeaponType: Record<
	DamageType,
	"MAIN" | "SUB" | "SPECIAL"
> = {
	NORMAL_MIN: "MAIN",
	NORMAL_MAX: "MAIN",
	TURRET_MAX: "MAIN",
	TURRET_MIN: "MAIN",
	SECONDARY_MODE_MAX: "MAIN",
	SECONDARY_MODE_MIN: "MAIN",
	NORMAL_MAX_FULL_CHARGE: "MAIN",
	DIRECT: "MAIN",
	DIRECT_MIN: "MAIN",
	DIRECT_MAX: "MAIN",
	DIRECT_SECONDARY_MAX: "MAIN",
	DIRECT_SECONDARY_MIN: "MAIN",
	FULL_CHARGE: "MAIN",
	MAX_CHARGE: "MAIN",
	TAP_SHOT: "MAIN",
	DISTANCE: "MAIN",
	DISTANCE_JUMP: "MAIN",
	SPLASH: "MAIN",
	BOMB_NORMAL: "SUB",
	BOMB_DIRECT: "SUB",
	SPLATANA_VERTICAL: "MAIN",
	SPLATANA_VERTICAL_DIRECT: "MAIN",
	SPLATANA_HORIZONTAL: "MAIN",
	SPLATANA_HORIZONTAL_DIRECT: "MAIN",
	SPLASH_MIN: "MAIN",
	SPLASH_MAX: "MAIN",
	SPLASH_HORIZONTAL_MAX: "MAIN",
	SPLASH_HORIZONTAL_MIN: "MAIN",
	SPLASH_VERTICAL_MAX: "MAIN",
	SPLASH_VERTICAL_MIN: "MAIN",
	ROLL_OVER: "MAIN",
	WAVE: "SPECIAL",
	SPECIAL_MAX_CHARGE: "SPECIAL",
	SPECIAL_MIN_CHARGE: "SPECIAL",
	SPECIAL_INHALE: "SPECIAL",
	SPECIAL_SWING: "SPECIAL",
	SPECIAL_THROW: "SPECIAL",
	SPECIAL_THROW_DIRECT: "SPECIAL",
	SPECIAL_BULLET_MIN: "SPECIAL",
	SPECIAL_BULLET_MAX: "SPECIAL",
	SPECIAL_SPLASH_MAX: "SPECIAL",
	SPECIAL_SPLASH_MIN: "SPECIAL",
	SPECIAL_CANNON: "SPECIAL",
	SPECIAL_BUMP: "SPECIAL",
	SPECIAL_JUMP: "SPECIAL",
	SPECIAL_TICK: "SPECIAL",
	COMBO: "MAIN",
};

export const RAINMAKER_SPEED_PENALTY_MODIFIER = 0.8;

export const UNKNOWN_SHORT = "U";

export const MAX_AP = 57;

export const MAIN_SLOT_AP = 10;
export const SUB_SLOT_AP = 3;

/** Ways of shooting a main weapon that fly differently, see `Range_Variants` of the weapon params */
export const RANGE_VARIANT_KEYS = [
	"vertical",
	"horizontal",
	"tap",
	"hold",
	"long",
	"short",
	"ground",
	"jump",
	"charged",
	"partialCharge",
	"standard",
	"turret",
] as const;

/** How many active players the opponent's team has more than the user's team */
export const TENACITY_PLAYER_DEFICITS = [1, 2, 3] as const;

/** Special points Tenacity passively grants per second. Unaffected by Special Charge Up. */
export const TENACITY_SPECIAL_POINTS_PER_SECOND: Record<
	TenacityPlayerDeficit,
	number
> = {
	1: 3.24,
	2: 5.4,
	3: 7.56,
};

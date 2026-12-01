/**
 * Combo search: given the damage a target has already taken, every weapon damage that finishes
 * them off within a couple of hits. Unlike the comp's damage combos it looks at the base kit of every
 * weapon, not just the picked ones, and damages come from the build analyzer's stats of each weapon.
 */

import type {
	AnyWeapon,
	DamageType,
} from "~/features/build-analyzer/analyzer-types";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import {
	TORPEDO_ID,
	weaponCategories,
	weaponIdToBaseWeaponId,
} from "~/modules/in-game-lists/weapon-ids";
import {
	LETHAL_DAMAGE,
	MAX_COMBO_SEARCH_HITS,
	MAX_COMBO_SEARCH_RESULTS,
} from "../comp-analyzer-constants";
import type { WeaponDamageSource } from "../comp-analyzer-types";
import * as DamageCombos from "./DamageCombos";

const NOT_COMBO_DAMAGE_TYPES: DamageType[] = [
	"SPECIAL_TICK",
	"SPECIAL_INHALE",
	"ROLL_OVER",
	"MAX_CHARGE",
	"NORMAL_MIN",
	"SECONDARY_MODE_MIN",
	"TURRET_MIN",
	"DIRECT_MIN",
	"DIRECT_SECONDARY_MIN",
	"SPLASH_MIN",
	"SPECIAL_SPLASH_MIN",
	"SPECIAL_BULLET_MIN",
];

/** Left out of the suggestions (Torpedo's splash too) but still found by the search */
const NOT_SUGGESTED_DAMAGE_TYPES: DamageType[] = [
	"SPLATANA_HORIZONTAL_DIRECT",
	"SPECIAL_BUMP",
];

/** Types shown as "Splash", the damage of which falls off with the distance inside the radius */
const SPLASH_DAMAGE_TYPES: DamageType[] = ["DISTANCE", "SPLASH", "BOMB_NORMAL"];

interface ComboDamage {
	type: DamageType;
	/** The highest damage, which is the only one unless the damage is a range */
	value: number;
	minValue: number;
}

export interface ComboSearchSuggestion {
	weaponType: AnyWeapon["type"];
	damageType: DamageType;
	/** The highest damage of the type, the only one unless it is a splash range */
	damage: number;
	/** The lowest damage of a splash range, otherwise the same as `damage` */
	minDamage: number;
	/** Main weapons of the comp the damage comes from, one per time a weapon is picked (kits included) */
	weaponIds: MainWeaponId[];
}

interface ComboSearchResult {
	weapon: AnyWeapon;
	damageType: DamageType;
	/** The highest damage of the type, the only one unless it is a splash range */
	damageValue: number;
	/** The lowest damage of a splash range, otherwise the same as `damageValue`. Hits are counted with it */
	minDamageValue: number;
	hitCount: number;
}

/**
 * Every damage of the given weapon type that takes a target with `damage` already taken to a
 * splat, with the fewest hits it needs. Fewest hits first, then lowest damage, cut off at
 * `MAX_COMBO_SEARCH_RESULTS`. A splash is one range, its hits counted with the lowest damage.
 * Sub weapon damages are lowered by the target's `targetSubDefenseAp` of Sub Defense Up.
 */
export function search(
	damage: number,
	weaponType: AnyWeapon["type"],
	targetSubDefenseAp = 0,
): ComboSearchResult[] {
	const missingDamage = Number((LETHAL_DAMAGE - damage).toFixed(1));
	const results: ComboSearchResult[] = [];
	const seen = new Set<string>();

	const baseKitWeaponIds = (
		weaponCategories.flatMap((category) => category.weaponIds) as MainWeaponId[]
	).filter((weaponId) => weaponIdToBaseWeaponId(weaponId) === weaponId);
	const sources = DamageCombos.damageSources(
		baseKitWeaponIds,
		weaponType === "SUB" ? targetSubDefenseAp : 0,
	);

	for (const source of sources) {
		for (const candidate of comboDamages(source.damages, weaponType)) {
			const hitCount = Math.ceil(
				Number((missingDamage / candidate.minValue).toFixed(6)),
			);
			if (hitCount > MAX_COMBO_SEARCH_HITS) continue;
			// splatting on its own is not a combo, however many hits it takes
			if (candidate.minValue * hitCount >= LETHAL_DAMAGE) continue;

			const weapon = toWeapon(source.weaponId, weaponType);
			const key = `${weapon.id}-${candidate.type}-${candidate.value}`;
			// every main weapon carrying a sub or special repeats its damages
			if (seen.has(key)) continue;
			seen.add(key);

			results.push({
				weapon,
				damageType: candidate.type,
				damageValue: candidate.value,
				minDamageValue: candidate.minValue,
				hitCount,
			});
		}
	}

	return results
		.sort(
			(a, b) => a.hitCount - b.hitCount || a.minDamageValue - b.minDamageValue,
		)
		.slice(0, MAX_COMBO_SEARCH_RESULTS);
}

/**
 * The damages of the comp's weapons as damages to search for: mains first, then subs, then specials,
 * each in comp order with a weapon's highest damage first. The same damage of the same weapon,
 * however many times or with whichever kit it is picked, is one suggestion.
 */
export function suggestions(
	weaponIds: MainWeaponId[],
	targetSubDefenseAp = 0,
): ComboSearchSuggestion[] {
	const sources = DamageCombos.damageSources(weaponIds, targetSubDefenseAp);
	const result: ComboSearchSuggestion[] = [];

	for (const weaponType of ["MAIN", "SUB", "SPECIAL"] as const) {
		for (const source of sources) {
			const damages = comboDamages(source.damages, weaponType)
				.filter(
					(damage) =>
						!NOT_SUGGESTED_DAMAGE_TYPES.includes(damage.type) &&
						!isTorpedoSplash(source.weaponId, weaponType, damage.type),
				)
				.map((damage) => ({
					type: damage.type,
					value: Number(damage.value.toFixed(1)),
					minValue: Number(damage.minValue.toFixed(1)),
				}))
				.sort(
					(a, b) =>
						b.value - a.value || horizontalBeforeVertical(a.type, b.type),
				);

			for (const damage of damages) {
				const existing = result.find(
					(suggestion) =>
						suggestion.weaponType === weaponType &&
						suggestion.damageType === damage.type &&
						suggestion.damage === damage.value &&
						suggestion.minDamage === damage.minValue &&
						damageOwner(suggestion.weaponIds[0], weaponType) ===
							damageOwner(source.weaponId, weaponType),
				);

				if (!existing) {
					result.push({
						weaponType,
						damageType: damage.type,
						damage: damage.value,
						minDamage: damage.minValue,
						weaponIds: [source.weaponId],
					});
				} else if (weaponType === "MAIN") {
					existing.weaponIds.push(source.weaponId);
				}
			}
		}
	}

	return result;
}

/**
 * The damages of a weapon type that can be part of a combo, not lethal on their own. All the tiers
 * of the types labelled "Splash" are one range, since which one hits depends on the distance.
 */
function comboDamages(
	damages: WeaponDamageSource["damages"],
	weaponType: AnyWeapon["type"],
): ComboDamage[] {
	const result: ComboDamage[] = [];

	for (const damage of damages) {
		if (
			damage.weaponType !== weaponType ||
			NOT_COMBO_DAMAGE_TYPES.includes(damage.type) ||
			damage.value <= 0 ||
			damage.value >= LETHAL_DAMAGE
		) {
			continue;
		}

		const splash = result.find(
			(existing) =>
				SPLASH_DAMAGE_TYPES.includes(existing.type) &&
				SPLASH_DAMAGE_TYPES.includes(damage.type),
		);
		if (splash) {
			splash.value = Math.max(splash.value, damage.value);
			splash.minValue = Math.min(splash.minValue, damage.value);
		} else {
			result.push({
				type: damage.type,
				value: damage.value,
				minValue: damage.value,
			});
		}
	}

	return result;
}

function isTorpedoSplash(
	mainWeaponId: MainWeaponId,
	weaponType: AnyWeapon["type"],
	damageType: DamageType,
) {
	return (
		weaponType === "SUB" &&
		SPLASH_DAMAGE_TYPES.includes(damageType) &&
		mainWeaponParams(mainWeaponId).subWeaponId === TORPEDO_ID
	);
}

function horizontalBeforeVertical(a: DamageType, b: DamageType) {
	const isHorizontal = (type: DamageType) => type.includes("HORIZONTAL");
	const isVertical = (type: DamageType) => type.includes("VERTICAL");

	if (isHorizontal(a) && isVertical(b)) return -1;
	if (isVertical(a) && isHorizontal(b)) return 1;
	return 0;
}

function damageOwner(
	mainWeaponId: MainWeaponId,
	weaponType: AnyWeapon["type"],
) {
	return weaponType === "MAIN"
		? weaponIdToBaseWeaponId(mainWeaponId)
		: toWeapon(mainWeaponId, weaponType).id;
}

function toWeapon(
	mainWeaponId: MainWeaponId,
	weaponType: AnyWeapon["type"],
): AnyWeapon {
	const params = mainWeaponParams(mainWeaponId);

	switch (weaponType) {
		case "MAIN":
			return { type: weaponType, id: mainWeaponId };
		case "SUB":
			return { type: weaponType, id: params.subWeaponId };
		case "SPECIAL":
			return { type: weaponType, id: params.specialWeaponId };
	}
}

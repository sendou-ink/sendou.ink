/**
 * Range circles of special weapons, as drawn on the map planner and the comp analyzer. Projectile
 * specials (Trizooka, Crab Tank…) reuse the main weapon trajectory model of `WeaponRange`, area
 * specials carry a radius in their params.
 */

import type {
	DistanceDamage,
	SpecialWeaponParams,
} from "~/features/build-analyzer/analyzer-types";
import {
	mainWeaponParams,
	specialWeaponParams,
} from "~/features/build-analyzer/core/utils";
import type {
	MainWeaponId,
	SpecialWeaponId,
} from "~/modules/in-game-lists/types";
import { specialWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import * as WeaponRange from "./WeaponRange";

/** Range of a special: how far its projectile flies, or the radius of its area. */
export interface SpecialWeaponRangeResult {
	/** In game distance units. */
	range: number;
	/** Extra outer radius of the projectile's blast, in game distance units. */
	blastRadius?: number;
	/** Radius of the explosion around a radius special when it is wider than `range`, in game distance units. */
	outerRadius?: number;
	rangeType: "projectile" | "radius";
	/** Blast radius at minimum charge of a special that charges its blast (Ink Vac), in game distance units. `range` is then the radius at maximum charge. */
	minRadius?: number;
}

/**
 * Range circle of a special, or `null` when it has none worth drawing. Values come from
 * `weapon-params.ts`: projectile specials reuse the main weapon trajectory model, the rest carry a radius.
 */
export function ofSpecial(
	specialWeaponId: SpecialWeaponId,
): SpecialWeaponRangeResult | null {
	const params = specialWeaponParams(specialWeaponId);

	if (params.Range_Radius !== undefined) {
		const explosionDistance = lastDamageDistance(params);
		if (
			explosionDistance === undefined ||
			explosionDistance === params.Range_Radius
		) {
			return { range: params.Range_Radius, rangeType: "radius" };
		}

		// wider than the radius: an outer ring around it (Reefslider, Triple Splashdown)
		if (explosionDistance > params.Range_Radius) {
			return {
				range: params.Range_Radius,
				outerRadius: explosionDistance,
				rangeType: "radius",
			};
		}

		// narrower: the blast at the end of the reach (Zipcaster)
		return {
			range: params.Range_Radius,
			blastRadius: explosionDistance,
			rangeType: "projectile",
		};
	}

	if (params.Range_Distance !== undefined) {
		return {
			range: params.Range_Distance,
			blastRadius: params.Range_BlastRadius,
			rangeType: "projectile",
		};
	}

	const minChargeDistance = exhaleBlastDistance(
		params,
		"ExhaleBlastParamMinChargeDistanceDamage",
	);
	const maxChargeDistance = exhaleBlastDistance(
		params,
		"ExhaleBlastParamMaxChargeDistanceDamage",
	);
	if (minChargeDistance !== undefined && maxChargeDistance !== undefined) {
		return {
			range: maxChargeDistance,
			minRadius: minChargeDistance,
			rangeType: "radius",
		};
	}

	const flightParams = WeaponRange.trajectoryParams(params);
	if (!flightParams) return null;

	const range = WeaponRange.groundRange(
		WeaponRange.simulateTrajectory(flightParams),
	);

	return {
		range,
		blastRadius: params.Range_BlastRadius,
		rangeType: "projectile",
	};
}

/** A special with its range. */
export interface SpecialWeaponWithRange extends SpecialWeaponRangeResult {
	specialWeaponId: SpecialWeaponId;
}

/** The special of a comp's weapon with its range. */
export interface CompSpecialWithRange extends SpecialWeaponWithRange {
	/** Position of the weapon in the comp */
	slot: number;
}

/** Ranges of the specials of a comp's weapons in comp order, the ones without a range to draw left out. */
export function ofWeapons(weaponIds: MainWeaponId[]): CompSpecialWithRange[] {
	return weaponIds.flatMap((weaponId, slot) => {
		const { specialWeaponId } = mainWeaponParams(weaponId);
		const result = ofSpecial(specialWeaponId);
		return result ? [{ slot, specialWeaponId, ...result }] : [];
	});
}

/** Every special with a range to draw, widest first. */
export function allSpecials(): SpecialWeaponWithRange[] {
	return specialWeaponIds
		.flatMap((specialWeaponId): SpecialWeaponWithRange[] => {
			const result = ofSpecial(specialWeaponId);
			return result ? [{ specialWeaponId, ...result }] : [];
		})
		.sort((a, b) => b.range - a.range);
}

/** Distance where the special's damage falloff ends, `undefined` if it has none. */
function lastDamageDistance(params: SpecialWeaponParams) {
	const { DistanceDamage: distanceDamage } = params as {
		DistanceDamage?: DistanceDamage[];
	};

	return distanceDamage?.at(-1)?.Distance;
}

function exhaleBlastDistance(
	params: SpecialWeaponParams,
	key:
		| "ExhaleBlastParamMinChargeDistanceDamage"
		| "ExhaleBlastParamMaxChargeDistanceDamage",
) {
	const distanceDamage = (
		params as Partial<Record<typeof key, DistanceDamage[]>>
	)[key];

	return distanceDamage?.at(-1)?.Distance;
}

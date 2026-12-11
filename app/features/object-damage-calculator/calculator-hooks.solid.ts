// twin-of: calculator-hooks.ts@160e0839db04
import { type Accessor, createMemo } from "solid-js";
import { exampleMainWeaponIdWithSpecialWeaponId } from "~/modules/in-game-lists/weapon-ids";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { assertType } from "~/utils/types";
import type { DAMAGE_TYPE } from "../build-analyzer/analyzer-constants";
import type {
	AnalyzedBuild,
	AnyWeapon,
} from "../build-analyzer/analyzer-types";
import { buildStats } from "../build-analyzer/core/stats";
import { COMBINED_DAMAGE_TYPE } from "./calculator-constants";
import { calculatorSearchParams } from "./calculator-search-params";
import type { CalculatorDamageType } from "./calculator-types";
import {
	calculateDamage,
	resolveAllUniqueDamageTypes,
	resolveCombinedDamage,
} from "./core/objectDamage";

/**
 * Damage of `anyWeapon` to every object, following the calculator's search params.
 * Every returned field except `handleChange` is an accessor.
 */
export function useObjectDamage(anyWeapon: Accessor<AnyWeapon>) {
	const [params, setParams] = useSearchParamsTyped(calculatorSearchParams);

	const abilityPoints = () => params().ap;
	const isMultiShot = () => params().multi;
	const analyzed = createMemo(() => {
		const weapon = anyWeapon();
		return buildStats({
			weaponSplId:
				weapon.type === "MAIN"
					? weapon.id
					: weapon.type === "SPECIAL"
						? exampleMainWeaponIdWithSpecialWeaponId(weapon.id)
						: 0,
			hasTacticooler: false,
		});
	});

	const combinedDamage = createMemo(() => resolveCombinedDamage(anyWeapon()));
	const damageType = createMemo(() =>
		validatedDamageType({
			dmg: params().dmg,
			analyzed: analyzed(),
			anyWeapon: anyWeapon(),
		}),
	);

	const handleChange = ({
		newAbilityPoints = abilityPoints(),
		newDamageType = damageType(),
		newIsMultiShot = isMultiShot(),
	}: {
		newAbilityPoints?: number;
		newDamageType?: CalculatorDamageType;
		newIsMultiShot?: boolean;
	}) => {
		setParams({
			ap: newAbilityPoints,
			dmg: newDamageType ?? null,
			multi: newIsMultiShot,
		});
	};

	return {
		weapon: anyWeapon,
		isMultiShot,
		multiShotCount: () =>
			analyzed().stats.damages.find(
				(d) =>
					d.type ===
					(damageType() === COMBINED_DAMAGE_TYPE
						? combinedDamage()?.direct
						: damageType()),
			)?.multiShots,
		handleChange,
		damagesToReceivers: createMemo(() => {
			const type = damageType();
			return type
				? calculateDamage({
						abilityPoints: new Map([
							["BRU", abilityPoints()],
							["SPU", abilityPoints()],
						]),
						analyzed: analyzed(),
						anyWeapon: anyWeapon(),
						damageType: type,
						isMultiShot: isMultiShot(),
					})
				: null;
		}),
		abilityPoints: () => String(abilityPoints()),
		damageType,
		allDamageTypes: createMemo(() =>
			resolveAllUniqueDamageTypes({
				analyzed: analyzed(),
				anyWeapon: anyWeapon(),
			}),
		),
		combinedDamage,
	};
}

const damageTypePriorityList = [
	"TURRET_MAX",
	"TURRET_MIN",
	"DIRECT_MAX",
	"DIRECT_SECONDARY_MAX",
	"DIRECT_SECONDARY_MIN",
	"DIRECT",
	"DIRECT_MIN",
	"FULL_CHARGE",
	"MAX_CHARGE",
	"NORMAL_MAX_FULL_CHARGE",
	"NORMAL_MAX",
	"NORMAL_MIN",
	"SPLASH",
	"TAP_SHOT",
	"DISTANCE",
	"DISTANCE_JUMP",
	"WAVE",
	"BOMB_DIRECT",
	"BOMB_NORMAL",
	"SPLATANA_VERTICAL_DIRECT",
	"SPLATANA_VERTICAL",
	"SPLATANA_HORIZONTAL_DIRECT",
	"SPLATANA_HORIZONTAL",
	"SPLASH_MIN",
	"SPLASH_MAX",
	"SPLASH_VERTICAL_MAX",
	"SPLASH_VERTICAL_MIN",
	"SPLASH_HORIZONTAL_MAX",
	"SPLASH_HORIZONTAL_MIN",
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
assertType<
	(typeof damageTypePriorityList)[number],
	(typeof DAMAGE_TYPE)[number]
>();

function validatedDamageType({
	dmg,
	analyzed,
	anyWeapon,
}: {
	dmg: CalculatorDamageType | null;
	analyzed: AnalyzedBuild;
	anyWeapon: AnyWeapon;
}): CalculatorDamageType | undefined {
	const damages =
		anyWeapon.type === "SPECIAL"
			? analyzed.stats.specialWeaponDamages
			: analyzed.stats.damages;

	const found = damages.find((d) => d.type === dmg);

	if (found) return found.type;
	if (resolveCombinedDamage(anyWeapon)) return COMBINED_DAMAGE_TYPE;

	const fallbackFound = damageTypePriorityList.find((type) =>
		damages.some((d) => d.type === type),
	);

	return fallbackFound;
}

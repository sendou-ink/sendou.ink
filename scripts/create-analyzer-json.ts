// To run this script drop the https://github.com/Leanny/splat3 repo into scripts/dicts/splat3

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as v from "valibot";
import type {
	BaseWeaponStats,
	DistanceDamage,
	MainWeaponParams,
	ParamsJson,
	RangeParams,
	SubWeaponParams,
	WeaponKit,
} from "~/features/build-analyzer/analyzer-types";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	SQUID_BEAKON_ID,
	subWeaponIds,
	weaponIdToBaseWeaponId,
} from "~/modules/in-game-lists/weapon-ids";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import {
	LANG_JSONS_TO_CREATE,
	loadLangDicts,
	loadSplPlayerParams,
	loadWeaponInfoMain,
	loadWeaponInfoSpecial,
	loadWeaponInfoSub,
	mainWeaponShouldBeSkipped,
	translationJsonFolderName,
	WEAPON_TYPES_TO_IGNORE,
	weaponParamsDir,
	weaponRowIdToFileName,
	withParamDefaults,
} from "./utils";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const playersParams = loadSplPlayerParams();
const weapons = loadWeaponInfoMain();
const subWeapons = loadWeaponInfoSub();
const specialWeapons = loadWeaponInfoSpecial();

type MainWeapon = (typeof weapons)[number];
type SubWeapon = (typeof subWeapons)[number];
type SpecialWeapon = (typeof specialWeapons)[number];
type TranslationArray = Array<{ language: string; key: string; value: string }>;

const KIT_PROPERTIES = [
	"SpecialPoint",
	"subWeaponId",
	"specialWeaponId",
] as const;

async function main() {
	const allMainWeaponParams: Record<number, MainWeaponParams> = {};
	const subWeaponsResult: Record<number, SubWeaponParams> = {};
	const specialWeaponsResult: any = {};
	const translations: TranslationArray = [];

	const langDicts = await loadLangDicts();
	const hasLangDicts = langDicts.length > 0;

	for (const weapon of weapons) {
		if (mainWeaponShouldBeSkipped(weapon)) continue;

		const rawParams = loadWeaponParamsObject(weapon);
		const params = combineSwingsIfSame(
			parametersToMainWeaponResult(weapon, rawParams),
		);

		if (hasLangDicts) {
			translationsToArray({
				arr: translations,
				internalName: weapon.__RowId,
				weaponId: weapon.Id,
				type: "Main",
				translations: langDicts,
			});
		}

		allMainWeaponParams[weapon.Id] = params;
	}

	const { baseWeaponStats, weaponKits } =
		splitIntoBaseStatsAndKits(allMainWeaponParams);

	for (const subWeapon of subWeapons) {
		if (subWeaponShouldBeSkipped(subWeapon)) continue;

		const rawParams = loadWeaponParamsObject(subWeapon);
		const params = parametersToSubWeaponResult(subWeapon, rawParams);

		if (hasLangDicts) {
			translationsToArray({
				arr: translations,
				internalName: subWeapon.__RowId,
				weaponId: subWeapon.Id,
				type: "Sub",
				translations: langDicts,
			});
		}

		subWeaponsResult[subWeapon.Id] = params;
	}

	for (const specialWeapon of specialWeapons) {
		if (specialWeaponShouldBeSkipped(specialWeapon)) continue;

		const rawParams = loadWeaponParamsObject(specialWeapon);
		const params: Record<string, any> =
			parametersToSpecialWeaponResult(rawParams);

		// Super Chumps has two distinct splash damage values (near/far)
		// that should be labeled separately in the analyzer
		const SUPER_CHUMP_SPECIAL_ID = 16;
		if (
			specialWeapon.Id === SUPER_CHUMP_SPECIAL_ID &&
			params.DistanceDamage?.length === 2
		) {
			const sorted = [...params.DistanceDamage].sort(
				(a: any, b: any) => b.Damage - a.Damage,
			);
			params.SplashDamageMax = [sorted[0]];
			params.SplashDamageMin = [sorted[1]];
			params.DistanceDamage = undefined;
		}

		Object.assign(params, specialWeaponRangeParams(specialWeapon, rawParams));

		if (hasLangDicts) {
			translationsToArray({
				arr: translations,
				internalName: specialWeapon.__RowId,
				weaponId: specialWeapon.Id,
				type: "Special",
				translations: langDicts,
			});
		}

		specialWeaponsResult[specialWeapon.Id] = params;
	}

	const toFile: ParamsJson = {
		baseWeaponStats,
		weaponKits,
		subWeapons: subWeaponsResult,
		specialWeapons: specialWeaponsResult,
	};

	const weaponParamsTs = `export const weaponParams = ${JSON.stringify(toFile, null, "\t")} as const;\n`;

	fs.writeFileSync(
		path.join(
			__dirname,
			"..",
			"app",
			"features",
			"build-analyzer",
			"data",
			"weapon-params.ts",
		),
		weaponParamsTs,
	);

	if (hasLangDicts) {
		writeTranslationsJsons(translations);
	}
	logWeaponIds(weaponKits);
}

function splitIntoBaseStatsAndKits(
	allParams: Record<number, MainWeaponParams>,
): {
	baseWeaponStats: Record<number, BaseWeaponStats>;
	weaponKits: Record<number, WeaponKit>;
} {
	const weaponGroups: Record<
		number,
		Array<{ id: number; params: MainWeaponParams }>
	> = {};

	for (const [idStr, params] of Object.entries(allParams)) {
		const id = Number(idStr) as MainWeaponId;
		const baseId = weaponIdToBaseWeaponId(id);
		if (!weaponGroups[baseId]) weaponGroups[baseId] = [];
		weaponGroups[baseId].push({ id, params });
	}

	const baseWeaponStats: Record<number, BaseWeaponStats> = {};
	const weaponKits: Record<number, WeaponKit> = {};

	for (const [baseIdStr, variants] of Object.entries(weaponGroups)) {
		const baseId = Number(baseIdStr);
		const firstVariant = variants[0].params;

		const nonKitProps = Object.keys(firstVariant).filter(
			(k) => !KIT_PROPERTIES.includes(k as (typeof KIT_PROPERTIES)[number]),
		) as Array<keyof MainWeaponParams>;

		const sharedProps: Partial<MainWeaponParams> = {};
		for (const prop of nonKitProps) {
			const firstVal = JSON.stringify(firstVariant[prop]);
			const allSame = variants.every(
				(variant) => JSON.stringify(variant.params[prop]) === firstVal,
			);
			if (allSame && firstVariant[prop] !== undefined) {
				(sharedProps as any)[prop] = firstVariant[prop];
			}
		}

		baseWeaponStats[baseId] = sharedProps as BaseWeaponStats;

		for (const variant of variants) {
			const kit: WeaponKit = {
				SpecialPoint: variant.params.SpecialPoint,
				subWeaponId: variant.params.subWeaponId,
				specialWeaponId: variant.params.specialWeaponId,
			};

			for (const prop of nonKitProps) {
				if (!(prop in sharedProps) && variant.params[prop] !== undefined) {
					(kit as any)[prop] = variant.params[prop];
				}
			}

			weaponKits[variant.id] = kit;
		}
	}

	return { baseWeaponStats, weaponKits };
}

function getWeaponCategoryName(weaponId: number): string | undefined {
	for (const category of [
		{ name: "SHOOTERS", range: [0, 199] },
		{ name: "BLASTERS", range: [200, 299] },
		{ name: "SHOOTERS", range: [300, 499] },
		{ name: "ROLLERS", range: [1000, 1099] },
		{ name: "BRUSHES", range: [1100, 1199] },
		{ name: "CHARGERS", range: [2000, 2099] },
		{ name: "SLOSHERS", range: [3000, 3099] },
		{ name: "SPLATLINGS", range: [4000, 4099] },
		{ name: "DUALIES", range: [5000, 5099] },
		{ name: "BRELLAS", range: [6000, 6099] },
		{ name: "STRINGERS", range: [7000, 7099] },
		{ name: "SPLATANAS", range: [8000, 8099] },
	]) {
		if (weaponId >= category.range[0] && weaponId <= category.range[1]) {
			return category.name;
		}
	}
	return undefined;
}

function extractRangeParams(
	weapon: MainWeapon,
	params: any,
): RangeParams &
	Pick<BaseWeaponStats, "Range_VariantKey" | "Range_Variants"> &
	Pick<
		BaseWeaponStats,
		"DistanceFullCharge" | "DistanceMaxCharge" | "DistanceMinCharge"
	> {
	const category = getWeaponCategoryName(weapon.Id);
	const isBrella = category === "BRELLAS";
	const isSlosher = category === "SLOSHERS";

	if (!category) {
		return {};
	}

	const zRate = params.spl__SpawnBulletAdditionMovePlayerParam?.ZRate;
	const isCharger = params.MoveParam?.$type === "spl__BulletChargerMoveParam";

	if (isCharger) {
		const chargeDistances = {
			DistanceFullCharge: params.MoveParam?.DistanceFullCharge,
			DistanceMaxCharge: params.MoveParam?.DistanceMaxCharge,
			DistanceMinCharge: params.MoveParam?.DistanceMinCharge,
		};
		if (
			chargeDistances.DistanceMinCharge === chargeDistances.DistanceFullCharge
		) {
			return chargeDistances;
		}

		return {
			...chargeDistances,
			Range_VariantKey: "charged",
			Range_Variants: [
				{
					Range_VariantKey: "tap",
					Range_Distance: chargeDistances.DistanceMinCharge,
				},
			],
		};
	}

	if (isSlosher) {
		const units = params.UnitGroupParam?.Unit;
		const unitIndexForRange: number = (units ?? []).reduce(
			(bestIndex: number, unit: any, index: number) =>
				(unit?.SpawnSpeedGround ?? 0) >
				(units[bestIndex]?.SpawnSpeedGround ?? 0)
					? index
					: bestIndex,
			0,
		);
		const unitForRange = units?.[unitIndexForRange];
		const isBloblobber = weapon.Id === 3030 || weapon.Id === 3031;
		const bounceAfterMaxSpeed =
			params.BounceGroupParam?.BounceParam?.find(
				(bounceParam: any) =>
					(bounceParam.UnitOrderNum ?? 0) === unitIndexForRange,
			)?.BounceAfterMaxSpeed ?? DEFAULT_BOUNCE_AFTER_MAX_SPEED;
		const blastDistanceDamage = params.BlastParam?.BlastParam?.DistanceDamage;
		return {
			...rangeParamsFromMoveParam(
				unitForRange?.MoveParam,
				unitForRange?.SpawnSpeedGround,
			),
			Range_ZRate: zRate,
			Range_BounceAfterMaxSpeed: isBloblobber ? bounceAfterMaxSpeed : undefined,
			Range_BurstFrame: isBloblobber ? BLOBLOBBER_BOUNCES : undefined,
			BlastRadius: blastDistanceDamage?.at(-1)?.Distance,
		};
	}

	const isRoller = category === "ROLLERS";
	if (isRoller) {
		const verticalUnit = params.VerticalSwingUnitGroupParam?.Unit?.[0];
		const horizontalUnit = params.WideSwingUnitGroupParam?.Unit?.[0];
		return {
			...rangeParamsFromMoveParam(
				verticalUnit?.UnitParam?.MoveParam,
				verticalUnit?.SpawnSpeedBase,
			),
			Range_SpawnAngle: verticalUnit?.SpawnRotateXDegreeBase,
			Range_DistanceDamage: distanceDamageCurve(
				params.VerticalSwingUnitGroupParam?.DamageParam?.Inside,
			),
			Range_ZRate: zRate,
			Range_VariantKey: "vertical",
			Range_Variants: [
				{
					...rangeParamsFromMoveParam(
						horizontalUnit?.UnitParam?.MoveParam,
						horizontalUnit?.SpawnSpeedBase,
					),
					Range_DistanceDamage: distanceDamageCurve(
						params.WideSwingUnitGroupParam?.DamageParam?.Inside,
					),
					Range_VariantKey: "horizontal",
				},
			],
		};
	}

	const isBrush = category === "BRUSHES";
	if (isBrush) {
		const unit = params.SwingUnitGroupParam?.Unit?.[0];
		return {
			...rangeParamsFromMoveParam(
				unit?.UnitParam?.MoveParam,
				unit?.SpawnSpeedBase,
			),
			Range_DistanceDamage: distanceDamageCurve(
				params.SwingUnitGroupParam?.DamageParam?.Inside,
			),
			Range_ZRate: zRate,
		};
	}

	const isSplatana = category === "SPLATANAS";
	if (isSplatana) {
		const swingParam = params.spl__WeaponSaberParam?.SwingParam;
		const splatanaRangeParams = (bulletParam: any, shotBulletOffset: any) => ({
			...rangeParamsFromMoveParam(bulletParam?.MoveParam),
			Range_SpawnOffsetZ: shotBulletOffset?.Z,
			Range_BurstFrame: bulletParam?.BurstParam?.BurstFrame,
		});
		return {
			...splatanaRangeParams(
				params.BulletSaberVerticalParam,
				swingParam?.ShotBulletOffset_Vertical,
			),
			Range_VariantKey: "charged",
			Range_Variants: [
				{
					...splatanaRangeParams(
						params.BulletSaberHorizontalParam,
						swingParam?.ShotBulletOffset_R,
					),
					Range_VariantKey: "tap",
				},
			],
		};
	}

	const isStringer = category === "STRINGERS";
	if (isStringer) {
		const bulletParam = params.spl__BulletStringerParam;
		const moveParam = bulletParam?.MoveParam;
		const isReefLux =
			weapon.Id === 7020 || weapon.Id === 7021 || weapon.Id === 7022;
		const blastRadius = isReefLux
			? undefined
			: bulletParam?.DetonationParam?.BlastParam?.DistanceDamage?.[0]?.Distance;
		return {
			...rangeParamsFromMoveParam(moveParam, moveParam?.SpawnSpeedMax),
			BlastRadius: blastRadius,
			Range_VariantKey: "charged",
			Range_Variants: [
				{
					...rangeParamsFromMoveParam(moveParam, moveParam?.SpawnSpeedMid),
					BlastRadius: blastRadius,
					Range_VariantKey: "partialCharge",
				},
			],
		};
	}

	const isSplatling = category === "SPLATLINGS";
	if (isSplatling) {
		const isBallpoint = weapon.Id === 4030 || weapon.Id === 4031;
		const splatlingRangeParams = (moveParam: any) =>
			rangeParamsFromMoveParam(
				moveParam,
				moveParam?.SpawnSpeedFirstLastAndSecond,
			);
		if (isBallpoint) {
			return {
				...splatlingRangeParams(params.VariableMoveParam),
				Range_VariantKey: "long",
				Range_Variants: [
					{
						...splatlingRangeParams(params.MoveParam),
						Range_VariantKey: "short",
					},
				],
			};
		}
		return splatlingRangeParams(params.MoveParam);
	}

	if (isBrella) {
		return {
			...rangeParamsFromMoveParam(
				params.spl__BulletShelterShotgunParam?.GroupParams?.[0]?.MoveParam,
			),
			Range_ZRate: zRate,
		};
	}

	const isBlaster = params.BlastParam?.DistanceDamage !== undefined;
	if (isBlaster) {
		const blasterRangeParams = (
			moveParam: any,
			burstParam: any,
			blastParam: any,
		) => ({
			...rangeParamsFromMoveParam(moveParam),
			Range_BurstFrame:
				burstParam?.BurstFrame ?? params.WeaponParam?.ShotGuideFrame,
			Range_ZRate: zRate,
			BlastRadius: blastParam?.DistanceDamage?.[1]?.Distance,
		});
		const groundRangeParams = blasterRangeParams(
			params.MoveParam,
			params.BlasterBurstParam,
			params.BlastParam,
		);
		if (!params.MoveJumpParam) return groundRangeParams;

		return {
			...groundRangeParams,
			Range_VariantKey: "ground",
			Range_Variants: [
				{
					...blasterRangeParams(
						params.MoveJumpParam,
						params.BlasterBurstJumpParam,
						params.BlastJumpParam,
					),
					Range_VariantKey: "jump",
				},
			],
		};
	}

	const shooterRangeParams = (moveParam: any) => ({
		...rangeParamsFromMoveParam(moveParam),
		Range_ZRate: zRate,
	});

	if (params.MoveLapOverParam) {
		return {
			...shooterRangeParams(params.MoveParam),
			Range_VariantKey: "standard",
			Range_Variants: [
				{
					...shooterRangeParams(params.MoveLapOverParam),
					Range_VariantKey: "turret",
				},
			],
		};
	}

	if (params.VariableMoveParam) {
		return {
			...shooterRangeParams(params.MoveParam),
			Range_VariantKey: "tap",
			Range_Variants: [
				{
					...shooterRangeParams(params.VariableMoveParam),
					Range_VariantKey: "hold",
				},
			],
		};
	}

	return shooterRangeParams(params.MoveParam);
}

// how many times a Bloblobber bubble bounces before bursting, not in the params
const BLOBLOBBER_BOUNCES = 3;
// game default of a bounce param that doesn't set its own (Bloblobber's first bubble)
const DEFAULT_BOUNCE_AFTER_MAX_SPEED = 0.4;

function rangeParamsFromMoveParam(
	moveParam: any,
	spawnSpeed: number | undefined = moveParam?.SpawnSpeed,
): RangeParams {
	return {
		Range_SpawnSpeed: spawnSpeed,
		Range_GoStraightStateEndMaxSpeed: moveParam?.GoStraightStateEndMaxSpeed,
		Range_GoStraightToBrakeStateFrame: moveParam?.GoStraightToBrakeStateFrame,
		Range_FreeGravity: moveParam?.FreeGravity,
		Range_FreeAirResist: moveParam?.FreeAirResist,
		Range_BrakeAirResist: moveParam?.BrakeAirResist,
		Range_BrakeGravity: moveParam?.BrakeGravity,
		Range_BrakeToFreeStateFrame: moveParam?.BrakeToFreeStateFrame,
		Range_BrakeToFreeVelocityY: moveParam?.BrakeToFreeVelocityY,
	};
}

// roller & brush ink damage falls off linearly between these distances
function distanceDamageCurve(damageParam: any): DistanceDamage[] | undefined {
	if (!damageParam) return undefined;

	const points: DistanceDamage[] = [
		{
			Damage: damageParam.DamageMaxValue,
			Distance: damageParam.DamageMaxDistance,
		},
		{
			Damage: damageParam.DamageHighValue,
			Distance: damageParam.DamageHighDistance,
		},
		{
			Damage: damageParam.DamageLowValue,
			Distance: damageParam.DamageLowDistance,
		},
		{
			Damage: damageParam.DamageMinValue,
			Distance: damageParam.DamageMinDistance,
		},
	];

	return points.filter(
		(point, i) =>
			i === 0 ||
			point.Damage !== points[i - 1].Damage ||
			point.Distance !== points[i - 1].Distance,
	);
}

function parametersToMainWeaponResult(
	weapon: MainWeapon,
	params: any,
): MainWeaponParams {
	const isSplatling = params.WeaponParam?.$type === "spl__WeaponSpinnerParam";
	const isSlosher = params.WeaponParam?.$type === "spl__WeaponSlosherParam";

	const InkConsume =
		!isSplatling && !isSlosher ? params.WeaponParam?.InkConsume : undefined;
	const InkConsumeFullChargeSplatling = isSplatling
		? params.WeaponParam?.InkConsume
		: undefined;

	const InkConsumeSlosher = isSlosher
		? params.WeaponParam?.InkConsume
		: undefined;

	// for blasters these values are the same and represent damage caused by direct
	const DamageParam_ValueDirect =
		params.DamageParam?.ValueMax &&
		params.DamageParam?.ValueMax === params.DamageParam?.ValueMin
			? params.DamageParam?.ValueMax
			: undefined;

	const MoveSpeed_Charge = () =>
		params.WeaponParam?.MoveSpeed_Charge ??
		params.spl__WeaponSaberParam?.SwingParam?.ChargeMoveVelLimit;

	const DamageParam_ValueMax = () => {
		if (DamageParam_ValueDirect) return undefined;

		return (
			params.DamageParam?.ValueMax ??
			params.spl__BulletStringerParam?.DamageParam?.DirectHitDamageMax ??
			params.spl__BulletShelterShotgunParam?.DamageEffectiveTotalMax
		);
	};

	const InkConsume_WeaponShelterShotgunParam = () => {
		return params.spl__WeaponShelterShotgunParam?.InkConsume;
	};

	const BlastParam_DistanceDamage = () => {
		// REEF-LUX has distance damage listed in params
		// but actually doesn't deal it in game
		if (weapon.Id === 7020 || weapon.Id === 7021 || weapon.Id === 7022)
			return undefined;

		return (
			params.BlastParam?.DistanceDamage ??
			params.BlastParam?.BlastParam?.DistanceDamage ??
			params.spl__BulletStringerParam?.DetonationParam?.BlastParam
				?.DistanceDamage
		);
	};

	const slosherDirectDamage = () => {
		const DamageParam_ValueDirectMax =
			params.UnitGroupParam?.Unit?.[0]?.DamageParam?.ValueMax;
		const DamageParam_ValueDirectMin =
			params.UnitGroupParam?.Unit?.[0]?.DamageParam?.ValueMin;

		if (
			DamageParam_ValueDirectMax &&
			DamageParam_ValueDirectMax === DamageParam_ValueDirectMin
		) {
			return {
				DamageParam_ValueDirect: DamageParam_ValueDirectMax,
			};
		}

		return {
			DamageParam_ValueDirectMax,
			DamageParam_ValueDirectMin,
		};
	};

	const slosherDirectDamageSecondary = () => {
		const isDreadWringer =
			weapon.Id === 3050 || weapon.Id === 3051 || weapon.Id === 3052;
		if (!isDreadWringer) return;

		const DamageParam_Secondary_ValueDirectMax =
			params.UnitGroupParam?.Unit?.[1]?.DamageParam?.ValueMax;
		const DamageParam_Secondary_ValueDirectMin =
			params.UnitGroupParam?.Unit?.[1]?.DamageParam?.ValueMin;

		return {
			DamageParam_Secondary_ValueDirectMax,
			DamageParam_Secondary_ValueDirectMin,
		};
	};

	const KeepChargeFullFrame =
		params.WeaponKeepChargeParam?.KeepChargeFullFrame ??
		params.spl__WeaponStringerParam?.ChargeKeepParam?.KeepChargeFullFrame;

	const isSloshingMachine = weapon.Id === 3020 || weapon.Id === 3021;

	const DamageParam_SplatanaHorizontalDirect =
		params.BulletSaberHorizontalParam?.DamageParam?.HitDamage +
		params.BulletSaberSlashHorizontalParam?.DamageParam?.DamageValue;

	const resolveMin = (
		valueOne: number | null | undefined,
		valueTwo: number | null | undefined,
	): number | undefined => {
		if (typeof valueOne !== "number" && typeof valueTwo !== "number")
			return undefined;

		if (typeof valueOne !== "number") return valueTwo as number;
		if (typeof valueTwo !== "number") return valueOne;

		return Math.min(valueOne, valueTwo);
	};

	const resolveMax = (
		valueOne: number | null | undefined,
		valueTwo: number | null | undefined,
	): number | undefined => {
		if (typeof valueOne !== "number" && typeof valueTwo !== "number")
			return undefined;

		if (typeof valueOne !== "number") return valueTwo as number;
		if (typeof valueTwo !== "number") return valueOne;

		return Math.max(valueOne, valueTwo);
	};

	const rangeParams = extractRangeParams(weapon, params);

	return {
		SpecialPoint: weapon.SpecialPoint,
		subWeaponId: resolveSubWeaponId(weapon),
		specialWeaponId: resolveSpecialWeaponId(weapon),
		overwrites: resolveOverwrites(params),
		...rangeParams,
		TripleShotSpanFrame: params.WeaponParam?.TripleShotSpanFrame,
		...fireRateParams(params),
		...splatlingParams(params),
		...brellaCanopyParams(params),
		WeaponSpeedType:
			params.MainWeaponSetting?.WeaponSpeedType === "Mid"
				? undefined
				: params.MainWeaponSetting?.WeaponSpeedType,
		MoveSpeed:
			params.WeaponParam?.MoveSpeed ??
			params.spl__WeaponShelterShotgunParam?.MoveSpeed,
		MoveSpeed_Charge: MoveSpeed_Charge(),
		MoveSpeedFullCharge:
			params.WeaponParam?.MoveSpeedFullCharge ??
			params.spl__WeaponStringerParam?.ChargeParam?.MoveSpeedFullCharge,
		MoveSpeedVariable:
			params.VariableWeaponParam?.MoveSpeed ??
			params.VariableShotParam?.MoveSpeed,
		DamageParam_ValueMax: DamageParam_ValueMax(),
		DamageParam_ValueMin: !DamageParam_ValueDirect
			? (params.DamageParam?.ValueMin ??
				params.spl__BulletStringerParam?.DamageParam?.DirectHitDamageMin)
			: undefined,
		DamageParam_ValueDirect,
		...slosherDirectDamage(),
		...slosherDirectDamageSecondary(),
		// Glooga turret mode damage
		DamageLapOverParam_ValueMax: params.DamageLapOverParam?.ValueMax,
		DamageLapOverParam_ValueMin: params.DamageLapOverParam?.ValueMin,
		BlastParam_SplashDamage: isSloshingMachine
			? params.UnitGroupParam?.Unit?.[1]?.DamageParam?.ValueMax
			: undefined,
		BlastParam_DistanceDamage: BlastParam_DistanceDamage(),
		BlastJumpParam_DistanceDamage: params.BlastJumpParam?.DistanceDamage,
		DamageParam_ValueFullCharge: params.DamageParam?.ValueFullCharge,
		DamageParam_ValueFullChargeMax:
			params.DamageParam?.ValueFullChargeMax !== DamageParam_ValueMax()
				? params.DamageParam?.ValueFullChargeMax
				: undefined,
		DamageParam_ValueMaxCharge: params.DamageParam?.ValueMaxCharge,
		DamageParam_ValueMinCharge: params.DamageParam?.ValueMinCharge,
		DamageParam_SplatanaVerticalDirect:
			params.BulletSaberSlashVerticalParam?.DamageParam?.DamageValue,
		DamageParam_SplatanaVertical:
			params.BulletSaberVerticalParam?.DamageParam?.HitDamage,
		DamageParam_SplatanaHorizontalDirect: Number.isNaN(
			DamageParam_SplatanaHorizontalDirect,
		)
			? undefined
			: DamageParam_SplatanaHorizontalDirect,
		DamageParam_SplatanaHorizontal:
			params.BulletSaberHorizontalParam?.DamageParam?.HitDamage,
		BodyParam_Damage: params.BodyParam?.Damage,
		Variable_Damage_ValueMax: params.VariableDamageParam?.ValueMax,
		Variable_Damage_ValueMin: params.VariableDamageParam?.ValueMin,
		SwingUnitGroupParam_DamageParam_DamageMinValue: resolveMin(
			params.SwingUnitGroupParam?.DamageParam?.Inside?.DamageMinValue,
			params.SwingUnitGroupParam?.DamageParam?.Outside?.DamageMinValue,
		),
		SwingUnitGroupParam_DamageParam_DamageMaxValue: resolveMax(
			params.SwingUnitGroupParam?.DamageParam?.Inside?.DamageMaxValue,
			params.SwingUnitGroupParam?.DamageParam?.Outside?.DamageMaxValue,
		),
		// roller splash damages
		VerticalSwingUnitGroupParam_DamageParam_DamageMinValue: resolveMin(
			params.VerticalSwingUnitGroupParam?.DamageParam?.Inside?.DamageMinValue,
			params.VerticalSwingUnitGroupParam?.DamageParam?.Outside?.DamageMinValue,
		),
		VerticalSwingUnitGroupParam_DamageParam_DamageMaxValue: resolveMax(
			params.VerticalSwingUnitGroupParam?.DamageParam?.Inside?.DamageMaxValue,
			params.VerticalSwingUnitGroupParam?.DamageParam?.Outside?.DamageMaxValue,
		),
		WideSwingUnitGroupParam_DamageParam_DamageMinValue: resolveMin(
			params.WideSwingUnitGroupParam?.DamageParam?.Inside?.DamageMinValue,
			params.WideSwingUnitGroupParam?.DamageParam?.Outside?.DamageMinValue,
		),
		WideSwingUnitGroupParam_DamageParam_DamageMaxValue: resolveMax(
			params.WideSwingUnitGroupParam?.DamageParam?.Inside?.DamageMaxValue,
			params.WideSwingUnitGroupParam?.DamageParam?.Outside?.DamageMaxValue,
		),
		CanopyHP: params.spl__BulletShelterCanopyParam?.CanopyHP,
		ChargeFrameFullCharge:
			params.WeaponParam?.ChargeFrameFullCharge ??
			(params.WeaponParam?.$type === "spl__WeaponSpinnerParam"
				? params.WeaponParam.ChargeFrame_Second
				: undefined) ??
			params.spl__WeaponStringerParam?.ChargeParam?.ChargeFrameFullCharge ??
			params.spl__WeaponSaberParam?.ChargeParam?.ChargeFrameFullCharge,
		KeepChargeFullFrame:
			KeepChargeFullFrame !== 1 ? KeepChargeFullFrame : undefined,
		Jump_DegSwerve: params.WeaponParam?.Jump_DegSwerve,
		Stand_DegSwerve: params.WeaponParam?.Stand_DegSwerve,
		Variable_Jump_DegSwerve:
			params.VariableWeaponParam?.Jump_DegSwerve ??
			params.VariableShotParam?.Jump_DegSwerve,
		Variable_Stand_DegSwerve:
			params.VariableWeaponParam?.Stand_DegSwerve ??
			params.VariableShotParam?.Stand_DegSwerve,
		InkRecoverStop:
			params.WeaponParam?.InkRecoverStop ??
			params.WeaponSwingParam?.InkRecoverStop ??
			params.spl__WeaponSaberParam?.SwingParam?.InkRecoverStop ??
			params.spl__WeaponShelterShotgunParam?.InkRecoverStop ??
			params.spl__WeaponStringerParam?.ChargeParam?.InkRecoverStop,
		InkRecoverStop_WeaponVerticalSwingParam:
			params.WeaponVerticalSwingParam?.InkRecoverStop,
		InkRecoverStop_WeaponWideSwingParam:
			params.WeaponWideSwingParam?.InkRecoverStop,
		InkConsume,
		InkConsumeVariable: params.VariableWeaponParam?.InkConsume,
		InkConsumeSlosher,
		// Snipewriter's full charge is split into several shots
		InkConsumeFullCharge:
			params.WeaponParam?.InkConsumeFullCharge === undefined
				? undefined
				: params.WeaponParam.InkConsumeFullCharge /
					(params.WeaponDivideChargerParam?.FullChargeDivideNum ?? 1),
		InkConsumeMinCharge:
			params.WeaponParam?.InkConsumeMinCharge ??
			params.spl__WeaponStringerParam?.ChargeParam?.InkConsumeMinCharge,
		InkConsumeFullChargeSplatling,
		InkConsume_WeaponSwingParam: params.WeaponSwingParam?.InkConsume,
		InkConsume_WeaponVerticalSwingParam:
			params.WeaponVerticalSwingParam?.InkConsume,
		InkConsume_WeaponWideSwingParam: params.WeaponWideSwingParam?.InkConsume,
		InkConsumeUmbrella_WeaponShelterCanopyParam:
			params.spl__WeaponShelterCanopyParam?.InkConsumeUmbrella !== 0
				? params.spl__WeaponShelterCanopyParam?.InkConsumeUmbrella
				: undefined,
		InkConsume_WeaponShelterShotgunParam:
			InkConsume_WeaponShelterShotgunParam(),
		InkConsume_SideStepParam: params.SideStepParam?.InkConsume,
		InkConsumeMaxPerFrame_WeaponRollParam:
			params.WeaponRollParam?.InkConsumeMaxPerFrame,
		InkConsume_SwingParam: params.spl__WeaponSaberParam?.SwingParam?.InkConsume,
		InkConsumeFullCharge_ChargeParam:
			params.spl__WeaponSaberParam?.ChargeParam?.InkConsumeFullCharge ??
			params.spl__WeaponStringerParam?.ChargeParam?.InkConsumeFullCharge,
	};
}

// these weapons share the shooter's shot timer: holding fire shoots every RepeatFrame frames
const REPEAT_FRAME_WEAPON_PARAM_TYPES = [
	"spl__WeaponShooterParam",
	"spl__WeaponManeuverParam",
	"spl__WeaponSpinnerParam",
];

function fireRateParams(params: any) {
	if (!REPEAT_FRAME_WEAPON_PARAM_TYPES.includes(params.WeaponParam?.$type)) {
		return {};
	}

	return {
		RepeatFrame: params.WeaponParam.RepeatFrame,
		RepeatFrame_Variable:
			params.VariableWeaponParam?.RepeatFrame ??
			params.VariableShotParam?.RepeatFrame,
	};
}

function splatlingParams(params: any) {
	if (params.WeaponParam?.$type !== "spl__WeaponSpinnerParam") return {};

	// Ballpoint Splatling has no separate first ring
	const hasFirstRing = params.WeaponParam.MaxShootingFrame_First > 1;

	return {
		ChargeFrame_First: hasFirstRing
			? params.WeaponParam.ChargeFrame_First
			: undefined,
		MaxShootingFrame_First: hasFirstRing
			? params.WeaponParam.MaxShootingFrame_First
			: undefined,
		MaxShootingFrame_Second: params.WeaponParam.MaxShootingFrame_Second,
	};
}

function brellaCanopyParams(params: any) {
	const canopy = params.spl__BulletShelterCanopyParam;
	if (!canopy) return {};

	const canLaunch = params.spl__WeaponShelterCanopyParam?.IsCanopyShot;

	return {
		CanopyCureHPPerFrame: canopy.CanopyCureHPPerFrame,
		CanopyDamage: canLaunch ? canopy.CanopyDamage : undefined,
		CanopyDamageIntervalFrame: canLaunch
			? canopy.CanopyDamageIntervalFrame
			: undefined,
		CanopyNakedFrame: params.spl__WeaponShelterCanopyParam?.CanopyNakedFrame,
	};
}

function combineSwingsIfSame(params: MainWeaponParams): MainWeaponParams {
	if (
		!params.InkConsume_WeaponVerticalSwingParam ||
		params.InkConsume_WeaponVerticalSwingParam !==
			params.InkConsume_WeaponWideSwingParam
	) {
		return params;
	}

	return {
		...params,
		InkConsume_WeaponSwingParam: params.InkConsume_WeaponVerticalSwingParam,
		InkConsume_WeaponVerticalSwingParam: undefined,
		InkConsume_WeaponWideSwingParam: undefined,
	};
}

function parametersToSubWeaponResult(
	subWeapon: SubWeapon,
	params: any,
): SubWeaponParams {
	const SubInkSaveLv = params.SubWeaponSetting?.SubInkSaveLv ?? 2;

	return {
		overwrites: resolveSubWeaponOverwrites(subWeapon, params),
		SubInkSaveLv,
		InkConsume: params.WeaponParam.InkConsume ?? 0.7,
		InkRecoverStop: params.WeaponParam.InkRecoverStop,
		DistanceDamage: params.BlastParamMaxCharge?.DistanceDamage
			? // curling bomb difference charge to same key
				[
					params.BlastParamMaxCharge.DistanceDamage,
					params.BlastParamMinCharge?.DistanceDamage,
				]
			: params.BlastParam?.DistanceDamage,
		DirectDamage:
			params.MoveParam?.DirectDamage ?? params.MoveParam?.DamageDirectHit,
		// Splash Wall's HP scales with Sub Power Up and is in the overwrites instead
		ObjectHP:
			typeof params.MoveParam?.MaxHP === "number"
				? params.MoveParam.MaxHP
				: undefined,
		DistanceDamage_BlastParamArray: params.MoveParam?.BlastParamArray?.map(
			(b: any) => b.DistanceDamage,
		),
		DistanceDamage_BlastParamChase: params.BlastParamChase?.DistanceDamage,
		DistanceDamage_SplashBlastParam:
			params.BlastParamChase?.SplashBlastParam?.DistanceDamage,
	};
}

// Thrown targeting specials (Booyah Bomb, Super Chump, Triple Inkstrike, Ultra Stamp) are player-aimed
// with no throw-distance param, so their fly range is a per-special constant, all Booyah Bomb's value for now.
const BOOYAH_BOMB_FLY_DISTANCE = 27;
const SUPER_CHUMP_FLY_DISTANCE = 30;
const TRIPLE_INKSTRIKE_FLY_DISTANCE = 28;
const ULTRA_STAMP_FLY_DISTANCE = 24;
// not in the params, value from the "Calculating weapon range" community sheet
const CRAB_TANK_CANNON_SPAWN_SPEED = 2;

// Range circles for the map planner (see app/features/comp-analyzer/core/SpecialWeaponRange.ts):
// travel distance plus blast, or a single effect radius. Global (Tenta Missiles, Killer Wail), placed/utility
// (Big Bubbler, Tacticooler, Ink Storm, Ink Vac) and circle-less (Kraken Royale, Splattercolor Screen) specials are left out.
function specialWeaponRangeParams(
	specialWeapon: SpecialWeapon,
	rawParams: any,
): Record<string, number | undefined> {
	const outerBlastDistance = (blastParam: any): number | undefined =>
		blastParam?.DistanceDamage?.at(-1)?.Distance;

	const trajectoryFromMoveParam = (moveParam: any) => ({
		Range_SpawnSpeed: moveParam?.SpawnSpeed,
		Range_GoStraightStateEndMaxSpeed: moveParam?.GoStraightStateEndMaxSpeed,
		Range_GoStraightToBrakeStateFrame: moveParam?.GoStraightToBrakeStateFrame,
		Range_FreeGravity: moveParam?.FreeGravity,
		Range_FreeAirResist: moveParam?.FreeAirResist,
		Range_BrakeAirResist: moveParam?.BrakeAirResist,
		Range_BrakeGravity: moveParam?.BrakeGravity,
		Range_BrakeToFreeStateFrame: moveParam?.BrakeToFreeStateFrame,
		Range_BrakeToFreeVelocityY: moveParam?.BrakeToFreeVelocityY,
	});

	switch (specialWeapon.__RowId) {
		case "SpUltraShot": // Trizooka
			return {
				...trajectoryFromMoveParam(rawParams.MoveParam),
				Range_BlastRadius: outerBlastDistance(rawParams.BlastParam),
			};
		case "SpJetpack": // Inkjet (shot flies straight for a fixed distance)
			return {
				Range_Distance: rawParams.MoveParam?.Distance,
				Range_BlastRadius: outerBlastDistance(rawParams.BlastParam),
			};
		case "SpChariot": // Crab Tank (cannon shot)
			return {
				...trajectoryFromMoveParam(rawParams.CannonParam?.MoveParam),
				Range_SpawnSpeed: CRAB_TANK_CANNON_SPAWN_SPEED,
				Range_BlastRadius: outerBlastDistance(
					rawParams.CannonParam?.BlastParam,
				),
			};
		case "SpNiceBall": // Booyah Bomb (thrown, then bursts on impact)
			return {
				Range_Distance: BOOYAH_BOMB_FLY_DISTANCE,
				Range_BlastRadius: rawParams.BlastParam?.DamageRadiusEnd,
			};
		case "SpFirework": // Super Chump (thrown, chumps burst on impact)
			return {
				Range_Distance: SUPER_CHUMP_FLY_DISTANCE,
				Range_BlastRadius: outerBlastDistance(rawParams.IceParam?.BlastParam),
			};
		case "SpTripleTornado": // Triple Inkstrike (thrown beacons, strikes burst)
			return {
				Range_Distance: TRIPLE_INKSTRIKE_FLY_DISTANCE,
				Range_BlastRadius: rawParams.BlastParam?.DamageRadiusEnd,
			};
		case "SpUltraStamp": // Ultra Stamp (thrown stamp bursts on impact)
			return {
				Range_Distance: ULTRA_STAMP_FLY_DISTANCE,
				Range_BlastRadius: outerBlastDistance(rawParams.ThrowBlastParam),
			};
		case "SpSuperHook": // Zipcaster (grapple reach)
			return { Range_Radius: rawParams.WeaponParam?.MaxLengthHook };
		case "SpShockSonar": // Wave Breaker (tracking wave max radius, base Special Power Up)
			return {
				Range_Radius:
					rawParams.spl__BulletSpShockSonarParam?.WaveParam?.MaxRadius?.Low,
			};
		case "SpSkewer": // Reefslider (lethal blast)
			return {
				Range_Radius: rawParams.BulletBlastParam?.DistanceDamage?.[0]?.Distance,
			};
		case "SpPogo": // Triple Splashdown (lethal blast, per splashdown)
			return {
				Range_Radius: rawParams.BlastParamNormal?.DistanceDamage?.[0]?.Distance,
			};
		default:
			return {};
	}
}

function parametersToSpecialWeaponResult(params: any) {
	const result: any = {};

	for (const parentValue of Object.values(params)) {
		for (const entries of Object.entries(parentValue as any)) {
			const [key, value]: any = entries;
			if (
				key === "SubSpecialSpecUpList" ||
				value.High !== value.Mid ||
				value.Mid !== value.Low
			) {
				result[key] = value;
			}

			for (const innerEntries of Object.entries(value)) {
				const [innerMostKey, innerMostValue]: any = innerEntries;
				if (typeof innerMostValue !== "object") continue;
				if (
					innerMostKey === "SubSpecialSpecUpList" ||
					innerMostValue.High !== innerMostValue.Mid ||
					innerMostValue.Mid !== innerMostValue.Low
				) {
					result[innerMostKey] = innerMostValue;
				}
			}
		}
	}

	const resultUnwrapped = unwrapSubSpecialSpecUpList(result);

	const specialDurationFrameKeyAlises = [
		"LaserFrame",
		"RainyFrame",
		"SpecialTotalFrame",
	];

	for (const key of specialDurationFrameKeyAlises) {
		if (!resultUnwrapped[key]) continue;

		resultUnwrapped.SpecialDurationFrame = resultUnwrapped[key];
		resultUnwrapped[key] = undefined;
	}

	if (resultUnwrapped.SplashAroundPaintRadius) {
		resultUnwrapped.PaintRadius = {
			High:
				resultUnwrapped.SplashAroundPaintRadius.High +
				resultUnwrapped.PaintRadius.High,
			Mid:
				resultUnwrapped.SplashAroundPaintRadius.Mid +
				resultUnwrapped.PaintRadius.Mid,
			Low:
				resultUnwrapped.SplashAroundPaintRadius.Low +
				resultUnwrapped.PaintRadius.Low,
		};

		resultUnwrapped.SplashAroundPaintRadius = undefined;
	}

	// Big Bubbler's shield and weak point share one pool of HP, hits on the shield only take a fraction of it
	if (resultUnwrapped.MaxFieldHP) {
		const barrierParam = params.spl__BulletSpGreatBarrierMoveParam.BarrierParam;
		const damageRatio = barrierParam.DamgeRatio;
		invariant(
			typeof damageRatio === "number",
			"Big Bubbler damage ratio missing",
		);

		resultUnwrapped.MaxFieldHP = {
			High: barrierParam.MaxHP.High / damageRatio,
			Low: barrierParam.MaxHP.Low / damageRatio,
			Mid: barrierParam.MaxHP.Mid / damageRatio,
		};
	}

	const isUltraStamp = () => !!params.SwingBigBlastParam;
	const isCrabTank = () => !!params.CannonParam;
	const isKraken = () => !!params.BodyParam?.DamageJumpValue;
	const isInkjet = () => !!params.JetParam;
	const isScreen = () => !!params.WallParam;
	const isInkStorm = () => !!params.CloudParam;
	const isInkstrike = () => !!params.MotherParam;
	const isReefslider = () =>
		params.BulletParam?.$type === "spl__BulletSpSkewerParam";
	const isBooyahBomb = () =>
		params.BlastParam?.$type === "spl__BulletSpNiceBallBlastParam";

	const SwingDamage = () => {
		if (!isUltraStamp()) return;

		return [
			{
				Damage: params.spl__WeaponSpUltraStampParam.SwingDownDirectDamageValue,
				Distance: 0,
			},
			...params.SwingBigBlastParam.DistanceDamage,
		];
	};

	const ThrowDamage = () => {
		if (!isUltraStamp()) return;

		return params.ThrowBlastParam.DistanceDamage;
	};

	const Cannon = () => {
		if (!isCrabTank()) return;

		invariant(
			params.CannonParam.BlastParam.DistanceDamage,
			"Could not find cannon distance damage",
		);

		return [
			{
				Damage: params.CannonParam.DirectDamage,
				Distance: 1,
			},
			...params.CannonParam.BlastParam.DistanceDamage,
		];
	};

	const KrakenDirectDamage = () => {
		if (!isKraken()) return;

		return params.BodyParam.DamageDashValue;
	};

	const InkjetDirectDamage = () => {
		if (!isInkjet()) return;

		return params.MoveParam.DamageToPlayer;
	};

	const ScreenDirectDamage = () => {
		if (!isScreen()) return;

		return params.WallParam.DamageValue;
	};

	const BooyahBombTickDamage = () => {
		if (!isBooyahBomb()) return;

		return params.BlastParam.DamageValue;
	};

	const InkStormTickDamage = () => {
		if (!isInkStorm()) return;

		return params.CloudParam.DamageValue;
	};

	const InkstrikeTickDamage = () => {
		if (!isInkstrike()) return;

		return params.BlastParam.DamageValueStart;
	};

	return {
		ArmorHP:
			params.WeaponSpChariotParam?.ArmorHP ?? params.WeaponParam?.ArmorHP,
		GeneratorHP: params.spl__BulletSpShockSonarParam?.GeneratorParam?.MaxHP,
		overwrites: resultUnwrapped,
		DistanceDamage:
			params.BlastParam?.DistanceDamage ??
			params.HookBlastParam?.DistanceDamage ??
			params.spl__BulletBlastParam?.DistanceDamage ??
			params.BulletBlastParam?.DistanceDamage ??
			params.IceParam?.BlastParam?.DistanceDamage ??
			params.BlastParamNormal?.DistanceDamage,
		DirectDamage:
			params.DamageParam?.DirectHitDamage ??
			params.spl__BulletSpShockSonarParam?.GeneratorParam?.HitDamage ??
			KrakenDirectDamage() ??
			InkjetDirectDamage() ??
			ScreenDirectDamage(),
		WaveDamage: params.spl__BulletSpShockSonarParam?.WaveParam?.Damage,
		ExhaleBlastParamMinChargeDistanceDamage:
			params.ExhaleBlastParamMinCharge?.DistanceDamage,
		ExhaleBlastParamMaxChargeDistanceDamage:
			params.ExhaleBlastParamMaxCharge?.DistanceDamage,
		InhaleDamage: params.InhaleParam?.DamagePerFrameByObject,
		SwingDamage: SwingDamage(),
		ThrowDamage: ThrowDamage(),
		ThrowDirectDamage: params.ThrowMoveParam?.DirectDamageValue,
		BulletDamageMin: params.ShooterDamageParam?.ValueMin,
		BulletDamageMax: params.ShooterDamageParam?.ValueMax,
		CannonDamage: Cannon(),
		BumpDamage: isCrabTank()
			? params.BodyParam.Damage
			: isReefslider()
				? params.BulletParam.DamageValue
				: undefined,
		JumpDamage: params.BodyParam?.DamageJumpValue,
		TickDamage:
			BooyahBombTickDamage() ??
			InkStormTickDamage() ??
			InkstrikeTickDamage() ??
			params.spl__BulletSpMicroLaserBitParam?.LaserParam?.LaserDamage,
	};
}

function unwrapSubSpecialSpecUpList(result: any) {
	return Object.fromEntries(
		Object.entries(result).flatMap((entries) => {
			const [key, value]: any = entries;
			if (Array.isArray(value)) {
				return value.map((entry: any) => {
					if (
						entry.Value.Low === entry.Value.Mid &&
						entry.Value.Mid === entry.Value.High
					) {
						return [];
					}

					// datamine omits SpecUpType when it's the enum default
					return [entry.SpecUpType ?? "PaintRadius", entry.Value];
				});
			}

			return [[key, value]];
		}),
	);
}

function resolveSubWeaponId(weapon: MainWeapon) {
	const codeName = weapon.SubWeapon.replace("Work/Gyml/", "").replace(
		".spl__WeaponInfoSub.gyml",
		"",
	);

	const subWeaponObj = subWeapons.find((wpn) => codeName === wpn.__RowId);
	invariant(subWeaponObj, `Could not find sub weapon for '${weapon.__RowId}'`);
	invariant(
		subWeaponIds.includes(subWeaponObj.Id as any),
		"Invalid sub weapon id",
	);

	return subWeaponObj.Id as SubWeaponId;
}

function resolveSpecialWeaponId(weapon: MainWeapon) {
	const codeName = weapon.SpecialWeapon.replace("Work/Gyml/", "").replace(
		".spl__WeaponInfoSpecial.gyml",
		"",
	);

	const specialWeaponObj = specialWeapons.find(
		(wpn) => codeName === wpn.__RowId,
	);
	invariant(
		specialWeaponObj,
		`Could not find special weapon for '${codeName}'`,
	);

	return specialWeaponObj.Id as SpecialWeaponId;
}

const overwriteSchema = v.object({
	High: v.optional(v.number()),
	Mid: v.optional(v.number()),
	Low: v.optional(v.number()),
});

function resolveOverwrites(params: any) {
	const result: MainWeaponParams["overwrites"] = {};

	for (const [key, value] of Object.entries(params)) {
		const parsed = v.safeParse(overwriteSchema, value);

		resolveOverwritesWithArbitraryKeys(result, value);

		// each object has a $type property which we ignore
		if (
			key.includes("PlayerGearSkillParam") &&
			parsed.success &&
			Object.keys(parsed).length > 1
		) {
			const abilityKey = key.split("_").at(-1);
			invariant(abilityKey, `Could not find ability key for '${key}'`);

			if (!parsed.output.High && !parsed.output.Mid && !parsed.output.Low) {
				continue;
			}

			result[abilityKey] = {
				High: parsed.output.High,
				Mid: parsed.output.Mid,
				Low: parsed.output.Low,
			};
		}
	}

	if (Object.keys(result).length === 0) return;

	return result;
}

function resolveOverwritesWithArbitraryKeys(
	result: NonNullable<MainWeaponParams["overwrites"]>,
	paramsObj: unknown,
) {
	for (const [key, value] of Object.entries(
		paramsObj as Record<string, number>,
	)) {
		if (!key.startsWith("Overwrite_")) continue;
		if (value === -1) continue;

		let abilityKey = key.replace("Overwrite_", "");

		for (const type of ["High", "Mid", "Low"] as const) {
			const suffix = `_${type}`;
			if (!abilityKey.endsWith(suffix)) continue;

			abilityKey = abilityKey.replace(suffix, "");

			if (!result[abilityKey]) result[abilityKey] = {};

			result[abilityKey]![type] = value;
		}
	}
}

function resolveSubWeaponOverwrites(subWeapon: SubWeapon, params: any) {
	const result: SubWeaponParams["overwrites"] = {
		SpawnSpeedZSpecUp: params.MoveParam?.SpawnSpeedZSpecUp,
		PeriodFirst: params.MoveParam?.PeriodFirst,
		PeriodSecond: params.MoveParam?.PeriodSecond,
		MarkingFrameSubSpec:
			params.MoveParam?.MarkingFrameSubSpec ??
			params.MoveParam?.MarkingFrame ??
			params.AreaParam?.MarkingFrameSubSpec,
		SensorRadius: params.MoveParam?.SensorRadius,
		ExplosionRadius: params.AreaParam?.Distance,
		MaxHP: params.MoveParam?.MaxHP,
		SubSpecUpParam: (subWeapon.Id === SQUID_BEAKON_ID
			? {
					Low: 0.0,
					...playersParams.GameParameters.spl__PlayerBeaconSubSpecUpParam
						.SubSpecUpParam,
				}
			: undefined) as any,
	};

	return Object.fromEntries(
		Object.entries(result).filter(
			([_key, value]) =>
				value && (value.High !== value.Mid || value.Low !== value.High),
		),
	);
}

function subWeaponShouldBeSkipped(subWeapon: SubWeapon) {
	if (subWeapon.Id === 10000) return true;
	if (WEAPON_TYPES_TO_IGNORE.some((val) => subWeapon.__RowId.includes(val))) {
		return true;
	}

	return false;
}

function specialWeaponShouldBeSkipped(specialWeapon: SpecialWeapon) {
	if (
		WEAPON_TYPES_TO_IGNORE.some((val) => specialWeapon.Type.includes(val)) ||
		WEAPON_TYPES_TO_IGNORE.some((val) => specialWeapon.__RowId.includes(val))
	) {
		return true;
	}
	if (specialWeapon.__RowId === "SpGachihoko") return true;
	if (specialWeapon.__RowId === "SpGachihokoForEventMatch") return true;

	return false;
}

function loadWeaponParamsObject(
	weapon: MainWeapon | SubWeapon | SpecialWeapon,
) {
	const fileName = weaponRowIdToFileName(weapon.__RowId);

	return withParamDefaults(
		JSON.parse(fs.readFileSync(path.join(weaponParamsDir(), fileName), "utf8"))
			.GameParameters,
		fileName,
	) as any;
}

function translationsToArray({
	arr,
	internalName,
	weaponId,
	type,
	translations,
}: {
	arr: TranslationArray;
	internalName: string;
	weaponId: number;
	type: "Main" | "Sub" | "Special";
	translations: [
		langCode: string,
		translations: Record<string, Record<string, string>>,
	][];
}) {
	for (const langCode of LANG_JSONS_TO_CREATE) {
		const translationOfLanguage = translations.find((t) => t[0] === langCode);
		invariant(
			translationOfLanguage,
			`Could not find translation for '${langCode}'`,
		);

		const value =
			translationOfLanguage[1][`CommonMsg/Weapon/WeaponName_${type}`]?.[
				internalName
			];
		invariant(value, `Could not find translation for '${internalName}'`);

		arr.push({
			key: `${type.toUpperCase()}_${weaponId}`,
			language: langCode,
			value,
		});
	}
}

function writeTranslationsJsons(arr: TranslationArray) {
	for (const langCode of LANG_JSONS_TO_CREATE) {
		fs.writeFileSync(
			path.join(
				__dirname,
				"..",
				"locales",
				translationJsonFolderName(langCode),
				"weapons.json",
			),
			`${JSON.stringify(
				Object.fromEntries(
					arr
						.filter((val) => val.language === langCode)
						.map(({ key, value }) => [key, value]),
				),
				null,
				"\t",
			)}\n`,
		);
	}
}

function logWeaponIds(weaponKits: Record<number, WeaponKit>) {
	logger.info(JSON.stringify(Object.keys(weaponKits).map(Number)));
}

void main();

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

const ANALYZER_DATA_DIR = path.join(
	__dirname,
	"..",
	"app",
	"features",
	"build-analyzer",
	"data",
);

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

	const paramsWithoutKits: Omit<ParamsJson, "weaponKits"> = {
		baseWeaponStats,
		subWeapons: subWeaponsResult,
		specialWeapons: specialWeaponsResult,
	};

	fs.writeFileSync(
		path.join(ANALYZER_DATA_DIR, "weapon-kits.ts"),
		`export const weaponKits = ${toTabbedJson(weaponKits)} as const;\n`,
	);
	fs.writeFileSync(
		path.join(ANALYZER_DATA_DIR, "weapon-params.ts"),
		`import { weaponKits } from "./weapon-kits";

const paramsWithoutKits = ${toTabbedJson(paramsWithoutKits)} as const;

export const weaponParams = { ...paramsWithoutKits, weaponKits };\n`,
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
		Reach_ThrowDistance: subWeaponThrowDistance(subWeapon, params),
	};
}

/**
 * How far the sub lands from its thrower on flat ground at 0 AP of Sub Power Up, for the map
 * planner (`app/features/map-planner/core/PlanReach.ts`). Thrown subs share the bomb throw of the
 * thrown specials (`PlayerSubActionBombThrow`, see `throwDistance`) with their own pitch curve,
 * Angle Shooter flies straight `FlyingFrame` frames, bouncing off what it hits. Ink Mine and Squid
 * Beakon are put down where the player stands, and Curling Bomb's slide isn't traced, so none.
 */
function subWeaponThrowDistance(subWeapon: SubWeapon, params: any) {
	const moveParam = params.MoveParam;

	switch (subWeapon.__RowId) {
		case "LineMarker": {
			const speed = moveParam?.SpawnSpeedZSpecUp?.Low;
			const frames = moveParam?.FlyingFrame;
			if (speed === undefined || frames === undefined) return undefined;

			return Math.round(speed * frames * 100) / 100;
		}
		case "Shield":
			return throwDistance(moveParam, { pitchCurve: FLAT_PITCH_CURVE });
		case "Bomb_Curling":
		case "Beacon":
		case "Trap":
			return undefined;
		default:
			return throwDistance(moveParam);
	}
}

// not in the params, value from the "Calculating weapon range" community sheet
const CRAB_TANK_CANNON_SPAWN_SPEED = 2;

// Program defaults of params the files leave out, from the 12.0.0 program (splat3 source-ext
// `output/defaults-raw.json`). Throwing and the specials' movement were traced in its
// `notes/special-throws` and `notes/special-shapes`.
const THROW_MOVE_DEFAULTS = {
	SpawnSpeedY: 0,
	SpawnSpeedYWorldMin: -5,
	FlyGravity: 0.016,
	FlyPositionAirResist: 0.05866,
};
const INK_STORM_CLOUD_DEFAULTS = { CloudMoveSpeed: 0.06, RainWaitFrame: 15 };
const SUPER_CHUMP_PIPE_DEFAULTS = { SideRadius: 18 };
const TRIZOOKA_PITCH_DEGREES = { min: -50, max: 50 };
const TRIZOOKA_SHOT_FORWARD_OFFSET = 0.18;
/** From the wall's collision shape (actor pack `Wsp_ChimneyWall`), WallWidth sizes only an unused box */
const SPLATTERCOLOR_SCREEN_WALL_HALF_WIDTH = 11.2;
const ZIPCASTER_HOOK_BLAST_DEFAULTS = {
	HookBlastRadiusRt_MoveLenMin: 0.714,
	HookBlastMoveLen_Min: 6,
	HookBlastMoveLen_Max: 15,
};
const BOOYAH_BOMB_GO_STRAIGHT_FRAME = 17;
const ULTRA_STAMP_THROW_GO_STRAIGHT_FRAME = 8;

// Aim pitch (degrees) against the pitch ratio of the right stick / gyro, SplPlayer's
// `spl__BulletShotDirAllInkActionParam` (in the game files, not in Leanny's dump): thrown specials
// have their own entry, Triple Inkstrike falls back to the class default. The thrown subs share
// the thrown specials' curve, Splash Wall is always thrown flat.
const THROWN_SPECIAL_PITCH_CURVE = { max: 50, horizon: 0, min: -80 };
const DEFAULT_PITCH_CURVE = { max: 75, horizon: 5, min: -70 };
const FLAT_PITCH_CURVE = { max: 0, horizon: 0, min: 0 };
const PITCH_CURVE_K = { max: 0.152, horizon: 0.17, min: 0.178 };

// Where a throw starts from the player's feet: 1.1 up plus an offset (up, forward) turned with the
// aim pitch, see `throwDistance`
const PLAYER_THROW_OFFSET = { up: 0, forward: 0.18 };
const BOOYAH_BOMB_THROW_OFFSET = { up: 0.756, forward: -0.144 };
/** Booyah Bomb's extra start height (0.8) on top of the player hovering `HoverAltitude` (4) above the ground */
const BOOYAH_BOMB_THROW_HEIGHT = 0.8 + 4;
const ULTRA_STAMP_THROW_OFFSET = { up: 1, forward: -0.5 };

// Range circles of the comp analyzer and the map planner's reach (see
// app/features/comp-analyzer/core/SpecialWeaponRange.ts and app/features/map-planner/core/PlanReach.ts):
// travel distance plus blast, or a single effect radius, and for the planner what thrown and aimed
// specials do where they land. All at 0 AP of Special Power Up.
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
				Range_Distance: shotDistance(
					rawParams.MoveParam,
					rawParams.CollisionParam,
				),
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
		case "SpNiceBall": {
			// Booyah Bomb (thrown while hovering, then bursts on impact)
			const distance = throwDistance(rawParams.MoveParam, {
				offset: BOOYAH_BOMB_THROW_OFFSET,
				extraHeight: BOOYAH_BOMB_THROW_HEIGHT,
				goStraightFrame: BOOYAH_BOMB_GO_STRAIGHT_FRAME,
			});
			return {
				Range_Distance: distance,
				Range_BlastRadius: rawParams.BlastParam?.DamageRadiusEnd,
				Reach_ThrowDistance: distance,
			};
		}
		case "SpFirework": // Super Chump (decoys launched to a target 18-35 ahead, bursting on impact)
			return {
				Range_Distance: rawParams.WeaponParam?.TargetCenterDistanceMax,
				Range_BlastRadius: outerBlastDistance(rawParams.IceParam?.BlastParam),
				Reach_ThrowDistance: rawParams.WeaponParam?.TargetCenterDistanceMax,
				Reach_ThrowMinDistance: rawParams.WeaponParam?.TargetCenterDistanceMin,
				Reach_SpreadSideRadius:
					rawParams.PipeParam?.SideRadius ??
					SUPER_CHUMP_PIPE_DEFAULTS.SideRadius,
				Reach_SpreadDepthRadius: rawParams.PipeParam?.DepthRadius,
			};
		case "SpTripleTornado": {
			// Triple Inkstrike (thrown beacons, strikes burst)
			const distance = throwDistance(rawParams.MoveParam, {
				pitchCurve: DEFAULT_PITCH_CURVE,
			});
			return {
				Range_Distance: distance,
				Range_BlastRadius: rawParams.BlastParam?.DamageRadiusEnd,
				Reach_ThrowDistance: distance,
			};
		}
		case "SpUltraStamp": {
			// Ultra Stamp (thrown stamp bursts on impact)
			const distance = throwDistance(rawParams.ThrowMoveParam, {
				offset: ULTRA_STAMP_THROW_OFFSET,
				goStraightFrame: ULTRA_STAMP_THROW_GO_STRAIGHT_FRAME,
			});
			return {
				Range_Distance: distance,
				Range_BlastRadius: outerBlastDistance(rawParams.ThrowBlastParam),
				Reach_ThrowDistance: distance,
			};
		}
		case "SpSuperHook": {
			// Zipcaster: zips to the hook point and blasts there, smaller after a short zip
			const weapon = {
				...ZIPCASTER_HOOK_BLAST_DEFAULTS,
				...rawParams.WeaponParam,
			};
			return {
				Range_Radius: weapon.MaxLengthHook,
				Reach_ThrowMinDistance: weapon.MinLengthHook_Floor,
				Reach_HookBlastRadius: outerBlastDistance(rawParams.HookBlastParam),
				Reach_HookBlastShortRate: weapon.HookBlastRadiusRt_MoveLenMin,
				Reach_HookBlastShortLength: weapon.HookBlastMoveLen_Min,
				Reach_HookBlastFullLength: weapon.HookBlastMoveLen_Max,
			};
		}
		case "SpShockSonar": {
			// Wave Breaker (tracking wave max radius around where it's thrown)
			const sonar = rawParams.spl__BulletSpShockSonarParam;
			return {
				Range_Radius: sonar?.WaveParam?.MaxRadius?.Low,
				Reach_ThrowDistance: throwDistance(sonar?.GeneratorParam?.MoveParam),
			};
		}
		case "SpSkewer": {
			// Reefslider: rides MoveFrame frames, speeding up to MoveSpeed and braking as fast after
			// them, so as far as MoveSpeed for MoveFrame on flat ground; then the lethal blast
			const { MoveSpeed, MoveFrame } = rawParams.WeaponParam ?? {};
			return {
				Range_Radius: rawParams.BulletBlastParam?.DistanceDamage?.[0]?.Distance,
				Range_BlastRadius: outerBlastDistance(rawParams.BulletBlastParam),
				Reach_TravelDistance:
					MoveSpeed !== undefined && MoveFrame !== undefined
						? MoveSpeed * MoveFrame
						: undefined,
			};
		}
		case "SpPogo": // Triple Splashdown (lethal blast, per splashdown)
			return {
				Range_Radius: rawParams.BlastParamNormal?.DistanceDamage?.[0]?.Distance,
			};
		case "SpInkStorm": {
			// Ink Storm: the cloud drifts on in the direction it was thrown from when it starts to rain
			// until it stops
			const cloud = rawParams.CloudParam;
			const rainWaitFrame =
				cloud?.RainWaitFrame ?? INK_STORM_CLOUD_DEFAULTS.RainWaitFrame;
			const moveSpeed =
				cloud?.CloudMoveSpeed ?? INK_STORM_CLOUD_DEFAULTS.CloudMoveSpeed;
			return {
				Reach_ThrowDistance: throwDistance(rawParams.MoveParam),
				Reach_DriftRadius: cloud?.DamageRadius,
				Reach_DriftDistance:
					cloud?.RainyFrame?.Low !== undefined
						? moveSpeed * (cloud.RainyFrame.Low - rainWaitFrame)
						: undefined,
			};
		}
		case "SpChimney": {
			// Splattercolor Screen: the wall stands still StartUpFrame, then runs RunningFrame away from
			// the thrower, speeding up to MoveSpeed over TargetSpeedFrame, and keeps that speed while closing
			const wall = rawParams.WallParam;
			const { RunningFrame, TargetSpeedFrame, ClosingFrame } = wall ?? {};
			const moveSpeed = wall?.MoveSpeed?.Low;
			return {
				Reach_ThrowDistance: throwDistance(rawParams.MoveParam),
				Reach_WallHalfWidth: SPLATTERCOLOR_SCREEN_WALL_HALF_WIDTH,
				Reach_WallDistance:
					moveSpeed !== undefined &&
					RunningFrame !== undefined &&
					TargetSpeedFrame !== undefined &&
					ClosingFrame !== undefined
						? Math.round(
								(rampedDistance(moveSpeed, TargetSpeedFrame, RunningFrame) +
									moveSpeed * ClosingFrame) *
									100,
							) / 100
						: undefined,
			};
		}
		case "SpEnergyStand": // Tacticooler (thrown, drinks served around it)
			return {
				Reach_ThrowDistance: throwDistance(rawParams.MoveParam),
				Reach_AreaRadius: rawParams.FridgeParam?.ServeAreaRadius,
			};
		case "SpGreatBarrier": // Big Bubbler (put down where the player stands)
			return {
				Reach_AreaRadius:
					rawParams.spl__BulletSpGreatBarrierMoveParam?.BarrierParam?.MaxRadius,
			};
		case "SpBlower": {
			// Ink Vac: the suction reaches LengthMax ahead, widening from RadiusMin to RadiusMax
			const inhale = rawParams.InhaleParam;
			return {
				Reach_ConeLength: inhale?.LengthMax,
				Reach_ConeStartRadius: inhale?.RadiusMin?.Low,
				Reach_ConeEndRadius: inhale?.RadiusMax?.Low,
			};
		}
		case "SpMultiMissile": {
			// Tenta Missiles: for one target one missile on it and the rest on a ring around it, each
			// bursting where it lands
			const ring =
				rawParams.spl__BulletSpMultiMissileMoveParam?.TargetParam
					?.OneTargetCircleArray?.[1];
			const blast = outerBlastDistance(rawParams.spl__BulletBlastParam);
			return {
				Reach_AreaRadius:
					ring?.Radius !== undefined && blast !== undefined
						? ring.Radius + (ring.RandomOffset ?? 0) + blast
						: undefined,
			};
		}
		default:
			return {};
	}
}

/**
 * Farthest a thrown special lands on flat ground from a standing player at 0 AP, aimed at the best
 * pitch. The bullet leaves at `SpawnSpeedZ` along the aim plus `SpawnSpeedY` across it, the whole
 * velocity scaled down if it falls faster than `SpawnSpeedYWorldMin`, flies straight for
 * `GoStraightFrame` frames and then loses `FlyPositionAirResist` of its velocity and falls by
 * `FlyGravity` every frame.
 */
function throwDistance(
	moveParam: any,
	{
		pitchCurve = THROWN_SPECIAL_PITCH_CURVE,
		offset = PLAYER_THROW_OFFSET,
		extraHeight = 0,
		goStraightFrame = 0,
	}: {
		pitchCurve?: { max: number; horizon: number; min: number };
		offset?: { up: number; forward: number };
		extraHeight?: number;
		/** The class's default, for when the file leaves `GoStraightFrame` out */
		goStraightFrame?: number;
	} = {},
): number | undefined {
	const speedZ = moveParam?.SpawnSpeedZSpecUp?.Low;
	if (speedZ === undefined) return undefined;

	const speedY = moveParam.SpawnSpeedY ?? THROW_MOVE_DEFAULTS.SpawnSpeedY;
	const worldMinY =
		moveParam.SpawnSpeedYWorldMin ?? THROW_MOVE_DEFAULTS.SpawnSpeedYWorldMin;
	const gravity = moveParam.FlyGravity ?? THROW_MOVE_DEFAULTS.FlyGravity;
	const airResist =
		moveParam.FlyPositionAirResist ?? THROW_MOVE_DEFAULTS.FlyPositionAirResist;
	const straightFrames = Math.max(
		1,
		moveParam.GoStraightFrame ?? goStraightFrame,
	);

	let farthest = 0;
	for (let step = 0; step <= 4000; step++) {
		const ratio = step / 2000 - 1;
		const angle = (pitchDegrees(ratio, pitchCurve) * Math.PI) / 180;
		const up = ratio < 0 ? offset.up + (0.6 - offset.up) * -ratio : offset.up;
		let x = -up * Math.sin(angle) + offset.forward * Math.cos(angle);
		let y =
			1.1 +
			extraHeight +
			up * Math.cos(angle) +
			offset.forward * Math.sin(angle);
		let vx = speedZ * Math.cos(angle) - speedY * Math.sin(angle);
		let vy = speedZ * Math.sin(angle) + speedY * Math.cos(angle);
		if (vy < worldMinY) {
			vx *= worldMinY / vy;
			vy = worldMinY;
		}

		for (let frame = 0; frame < 3000; frame++) {
			if (frame >= straightFrames) {
				vx *= 1 - airResist;
				vy = vy * (1 - airResist) - gravity;
			}
			if (y + vy <= 0) {
				farthest = Math.max(farthest, x + (vx * y) / -vy);
				break;
			}
			x += vx;
			y += vy;
		}
	}

	return Math.round(farthest * 100) / 100;
}

/** How far something gets in `frames` frames speeding up evenly to `speed` over `rampFrames`. */
function rampedDistance(speed: number, rampFrames: number, frames: number) {
	let distance = 0;
	for (let frame = 1; frame <= frames; frame++) {
		distance += Math.min(1, frame / rampFrames) * speed;
	}

	return Math.round(distance * 100) / 100;
}

/**
 * Farthest Trizooka's shot (`spl__BulletSimpleMoveParam`) lands on flat ground, over the pitches it
 * can be aimed at. It flies straight, brakes until it falls fast enough, then falls freely, and lands
 * when its collision with the ground (growing over `ChangeFrameForField`) touches it.
 */
function shotDistance(move: any, collision: any): number | undefined {
	if (move?.SpawnSpeed === undefined || collision === undefined) {
		return undefined;
	}

	let farthest = 0;
	for (
		let degrees = TRIZOOKA_PITCH_DEGREES.min;
		degrees <= TRIZOOKA_PITCH_DEGREES.max;
		degrees += 0.1
	) {
		farthest = Math.max(
			farthest,
			shotLanding(move, collision, (degrees * Math.PI) / 180),
		);
	}

	return Math.round(farthest * 100) / 100;
}

function shotLanding(move: any, collision: any, angle: number) {
	let x = TRIZOOKA_SHOT_FORWARD_OFFSET * Math.cos(angle);
	let y = 1.1 + TRIZOOKA_SHOT_FORWARD_OFFSET * Math.sin(angle);
	let velocity = {
		x: move.SpawnSpeed * Math.cos(angle),
		y: move.SpawnSpeed * Math.sin(angle),
	};
	let state: "straight" | "brake" | "free" = "straight";
	let brakeFrame = 0;

	for (let frame = 0; frame < 3000; frame++) {
		if (state === "brake") {
			const braked = brakedVelocity(move, velocity, brakeFrame);
			velocity = braked.velocity;
			brakeFrame++;
			if (braked.isFree) state = "free";
		} else if (state === "free") {
			velocity = {
				x: velocity.x * (1 - move.FreeAirResist),
				y: velocity.y * (1 - move.FreeAirResist) - move.FreeGravity,
			};
		}
		if (frame === move.GoStraightToBrakeStateFrame - 1) state = "brake";

		const radius =
			collision.InitRadiusForField +
			(collision.EndRadiusForField - collision.InitRadiusForField) *
				Math.min(1, (frame + 1) / collision.ChangeFrameForField);
		const nextY = y + velocity.y;
		if (nextY - radius <= 0) {
			return x + (velocity.x * (y - radius)) / (y - nextY);
		}
		x += velocity.x;
		y = nextY;
	}

	return x;
}

/** One frame of braking, blending into falling freely within the frame it gets slow enough to */
function brakedVelocity(
	move: any,
	velocity: { x: number; y: number },
	brakeFrame: number,
) {
	let { x, y } = velocity;
	if (brakeFrame === 0) {
		const speed = Math.hypot(x, y);
		if (speed > move.GoStraightStateEndMaxSpeed) {
			x *= move.GoStraightStateEndMaxSpeed / speed;
			y *= move.GoStraightStateEndMaxSpeed / speed;
		}
	}
	const next = {
		x: x * (1 - move.BrakeAirResist),
		y: y * (1 - move.BrakeAirResist) - move.BrakeGravity,
	};
	const isFree =
		next.y < move.BrakeToFreeVelocityY &&
		(next.x ** 2 < move.BrakeToFreeVelocityXZ ** 2 ||
			move.BrakeToFreeStateFrame <= brakeFrame);
	if (!isFree) return { velocity: next, isFree };

	const blendY =
		y >= move.BrakeToFreeVelocityY
			? Math.min(1, (move.BrakeToFreeVelocityY - y) / (next.y - y))
			: 0;
	const blendXZ =
		Math.abs(x) >= move.BrakeToFreeVelocityXZ &&
		Math.abs(next.x) !== Math.abs(x)
			? Math.min(
					1,
					(move.BrakeToFreeVelocityXZ - Math.abs(x)) /
						(Math.abs(next.x) - Math.abs(x)),
				)
			: 0;
	const blend = Math.max(
		blendY,
		Math.min(blendXZ, move.BrakeToFreeStateFrame < brakeFrame ? 0 : 1),
	);
	const braked = { x: x + (next.x - x) * blend, y: y + (next.y - y) * blend };
	const falling = {
		x: braked.x * (1 - move.FreeAirResist),
		y: braked.y * (1 - move.FreeAirResist) - move.FreeGravity,
	};

	return {
		velocity: {
			x: braked.x + (falling.x - braked.x) * (1 - blend),
			y: braked.y + (falling.y - braked.y) * (1 - blend),
		},
		isFree,
	};
}

/** Cubic Bezier from the horizon to the max (ratio 1) or min (ratio -1) pitch, `spl__BulletShotDirParam` */
function pitchDegrees(
	ratio: number,
	curve: { max: number; horizon: number; min: number },
) {
	const isUp = ratio > 0;
	const t = Math.abs(ratio);
	const u = 1 - t;
	const end = isUp ? curve.max : curve.min;
	const first = isUp
		? curve.horizon + (curve.max - curve.min) * PITCH_CURVE_K.horizon
		: curve.horizon - (curve.max - curve.min) * PITCH_CURVE_K.horizon;
	const second = isUp
		? curve.max - 2 * (curve.max - curve.horizon) * PITCH_CURVE_K.max
		: curve.min + 2 * (curve.horizon - curve.min) * PITCH_CURVE_K.min;

	return (
		u ** 3 * curve.horizon +
		3 * t * u ** 2 * first +
		3 * t ** 2 * u * second +
		t ** 3 * end
	);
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

function toTabbedJson(value: unknown) {
	return JSON.stringify(value, null, "\t");
}

function logWeaponIds(weaponKits: Record<number, WeaponKit>) {
	logger.info(JSON.stringify(Object.keys(weaponKits).map(Number)));
}

void main();

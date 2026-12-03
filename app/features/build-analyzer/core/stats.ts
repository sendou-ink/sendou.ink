import { nanoid } from "nanoid";
import * as R from "remeda";
import type {
	Ability,
	MainWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	ANGLE_SHOOTER_ID,
	AUTO_BOMB_ID,
	BURST_BOMB_ID,
	CRAB_TANK_ID,
	CURLING_BOMB_ID,
	FIZZY_BOMB_ID,
	INK_MINE_ID,
	POINT_SENSOR_ID,
	SPLASH_WALL_ID,
	SPLAT_BOMB_ID,
	SPRINKLER_ID,
	SUCTION_BOMB_ID,
	subWeaponIds,
	TORPEDO_ID,
	ZIPCASTER_ID,
} from "~/modules/in-game-lists/weapon-ids";
import { invariant } from "~/utils/invariant";
import { cutToNDecimalPlaces } from "~/utils/number";
import { assertUnreachable } from "~/utils/types";
import {
	DAMAGE_TYPE,
	RAINMAKER_SPEED_PENALTY_MODIFIER,
	TENACITY_SPECIAL_POINTS_PER_SECOND,
} from "../analyzer-constants";
import type {
	AbilityPoints,
	AnalyzedBuild,
	DamageType,
	DistanceDamage,
	InkConsumeType,
	MainWeaponInkConsumptionStats,
	MainWeaponParams,
	SpecialWeaponParams,
	Stat,
	StatFunctionInput,
	SubWeaponParams,
	TenacityPlayerDeficit,
} from "../analyzer-types";
import { INK_CONSUME_TYPES } from "../analyzer-types";
import type { abilityValues as abilityValuesJson } from "../data/ability-values";
import {
	abilityPointsToEffects,
	apFromMap,
	mainWeaponParams as getMainWeaponParams,
	hasEffect,
	hpDivided,
	weaponIdToMultiShotCount,
	weaponParams,
} from "./utils";

export function buildStats({
	weaponSplId,
	abilityPoints = new Map(),
	mainOnlyAbilities = [],
	hasTacticooler,
}: {
	weaponSplId: MainWeaponId;
	abilityPoints?: AbilityPoints;
	mainOnlyAbilities?: Array<Ability>;
	hasTacticooler: boolean;
}): AnalyzedBuild {
	const mainWeaponParams = getMainWeaponParams(weaponSplId);

	const subWeaponParams =
		weaponParams().subWeapons[mainWeaponParams.subWeaponId];
	invariant(
		subWeaponParams,
		`Sub weapon with splId ${mainWeaponParams.subWeaponId} not found`,
	);

	const specialWeaponParams = weaponParams().specialWeapons[
		mainWeaponParams.specialWeaponId
	] as SpecialWeaponParams;
	invariant(
		specialWeaponParams,
		`Special weapon with splId ${mainWeaponParams.specialWeaponId} not found`,
	);

	const input: StatFunctionInput = {
		weaponSplId,
		mainWeaponParams,
		subWeaponParams,
		specialWeaponParams,
		abilityPoints,
		mainOnlyAbilities,
		hasTacticooler,
	};

	return {
		weapon: {
			subWeaponSplId: mainWeaponParams.subWeaponId,
			specialWeaponSplId: mainWeaponParams.specialWeaponId,
			brellaCanopyHp:
				mainWeaponParams.CanopyHP && mainWeaponParams.CanopyHP / 10,
			fullChargeSeconds: mainWeaponParams.ChargeFrameFullCharge
				? framesToSeconds(mainWeaponParams.ChargeFrameFullCharge)
				: undefined,
			maxChargeHoldSeconds: mainWeaponParams.KeepChargeFullFrame
				? framesToSeconds(mainWeaponParams.KeepChargeFullFrame)
				: undefined,
			speedType: mainWeaponParams.WeaponSpeedType ?? "Normal",
			multiShots: weaponIdToMultiShotCount(weaponSplId),
			shotsPerSecond: shotsPerSecond({
				repeatFrame: mainWeaponParams.RepeatFrame,
				tripleShotSpanFrame: mainWeaponParams.TripleShotSpanFrame,
			}),
			shotsPerSecondSecondaryMode: shotsPerSecond({
				repeatFrame: mainWeaponParams.RepeatFrame_Variable,
			}),
			firstRingChargeSeconds: optionalFramesToSeconds(
				mainWeaponParams.ChargeFrame_First,
			),
			firstRingFiringSeconds: optionalFramesToSeconds(
				mainWeaponParams.MaxShootingFrame_First,
			),
			fullChargeFiringSeconds: optionalFramesToSeconds(
				mainWeaponParams.MaxShootingFrame_Second,
			),
			brellaCanopyRegenHpPerSecond:
				typeof mainWeaponParams.CanopyCureHPPerFrame === "number"
					? hpDivided(mainWeaponParams.CanopyCureHPPerFrame * 60)
					: undefined,
			brellaCanopyLaunchedDamage:
				typeof mainWeaponParams.CanopyDamage === "number"
					? hpDivided(mainWeaponParams.CanopyDamage)
					: undefined,
			brellaCanopyLaunchedHitIntervalSeconds: optionalFramesToSeconds(
				mainWeaponParams.CanopyDamageIntervalFrame,
			),
			brellaCanopyReturnSeconds: optionalFramesToSeconds(
				mainWeaponParams.CanopyNakedFrame,
			),
		},
		stats: {
			specialPoint: specialPoint(input),
			specialLost: specialLost(input),
			specialLostSplattedByRP: specialLost(input, true),
			tenacitySecondsToSpecial: tenacitySecondsToSpecial(input),
			fullInkTankOptions: fullInkTankOptions(input),
			damages: damages(input),
			specialWeaponDamages: specialWeaponDamages(input),
			subWeaponDefenseDamages: subWeaponDefenseDamages(input),
			mainWeaponWhiteInkSeconds: optionalFramesToSeconds(
				mainWeaponParams.InkRecoverStop,
			),
			mainWeaponWhiteInkSecondsHorizontalSwing: optionalFramesToSeconds(
				mainWeaponParams.InkRecoverStop_WeaponWideSwingParam,
			),
			mainWeaponWhiteInkSecondsVerticalSwing: optionalFramesToSeconds(
				mainWeaponParams.InkRecoverStop_WeaponVerticalSwingParam,
			),
			subWeaponWhiteInkSeconds: framesToSeconds(subWeaponParams.InkRecoverStop),
			subWeaponInkConsumptionPercentage:
				subWeaponInkConsumptionPercentage(input),
			...mainWeaponInkConsumptionPercentages(input),
			mainWeaponRollSeconds: mainWeaponRollSeconds(input),
			squidFormInkRecoverySeconds: squidFormInkRecoverySeconds(input),
			humanoidFormInkRecoverySeconds: humanoidFormInkRecoverySeconds(input),
			runSpeed: runSpeed(input),
			runSpeedHoldingRainmaker: runSpeedHoldingRainmaker(input),
			shootingRunSpeed: shootingRunSpeed(input, "MoveSpeed"),
			shootingRunSpeedCharging: shootingRunSpeed(input, "MoveSpeed_Charge"),
			shootingRunSpeedFullCharge: shootingRunSpeed(
				input,
				"MoveSpeedFullCharge",
			),
			shootingRunSpeedSecondaryMode: shootingRunSpeed(
				input,
				"MoveSpeedVariable",
			),
			swimSpeed: swimSpeed(input),
			swimSpeedHoldingRainmaker: swimSpeedHoldingRainmaker(input),
			runSpeedInEnemyInk: runSpeedInEnemyInk(input),
			jumpHeightInEnemyInk: jumpHeightInEnemyInk(input),
			damageTakenInEnemyInkPerSecond: damageTakenInEnemyInkPerSecond(input),
			enemyInkDamageLimit: enemyInkDamageLimit(input),
			framesBeforeTakingDamageInEnemyInk:
				framesBeforeTakingDamageInEnemyInk(input),
			quickRespawnTime: respawnTime(input),
			quickRespawnTimeSplattedByRP: respawnTime(input, true),
			superJumpTimeGroundFrames: superJumpTimeGroundFrames(input),
			superJumpTimeTotal: superJumpTimeTotal(input),
			shotSpreadAir: shotSpreadAir(input),
			shotSpreadGround: mainWeaponParams.Stand_DegSwerve,
			shotAutofireSpreadAir: shotAutofireSpreadAir(input),
			shotAutofireSpreadGround: mainWeaponParams.Variable_Stand_DegSwerve,
			squidSurgeChargeFrames: squidSurgeChargeFrames(input),
			squidRollSpeedRetained: squidRollSpeedRetained(input),
			subDefPointSensorMarkedTimeInSeconds:
				subDefPointSensorMarkedTimeInSeconds(input),
			subDefInkMineMarkedTimeInSeconds: subDefInkMineMarkedTimeInSeconds(input),
			subDefAngleShooterMarkedTimeInSeconds:
				subDefAngleShooterMarkedTimeInSeconds(input),
			subDefToxicMistMovementReduction: subDefToxicMistMovementReduction(input),
			subQsjBoost: subQsjBoost(input),
			...subStats(input),
			specialDurationInSeconds: specialDurationInSeconds(input),
			specialDamageDistance: specialDamageDistance(input),
			specialPaintRadius: specialPaintRadius(input),
			specialFieldHp: specialFieldHp(input),
			specialDeviceHp: specialDeviceHp(input),
			specialHookInkConsumptionPercentage:
				specialHookInkConsumptionPercentage(input),
			specialInkConsumptionPerSecondPercentage:
				specialInkConsumptionPerSecondPercentage(input),
			specialReticleRadius: specialReticleRadius(input),
			specialThrowDistance: specialThrowDistance(input),
			specialMoveSpeed: specialMoveSpeed(input),
			specialAutoChargeRate: specialAutoChargeRate(input),
			specialMaxRadius: specialMaxRadius(input),
			specialRadiusRangeMin: specialRadiusRangeMin(input),
			specialRadiusRangeMax: specialRadiusRangeMax(input),
			specialPowerUpDuration: specialPowerUpDuration(input),
		},
	};
}

const SPLATTERSHOT_JR_ID = 10;
const CUSTOM_SPLATTERSHOT_JR_ID = 11;
function inkTankSize(weaponSplId: StatFunctionInput["weaponSplId"]) {
	if ([SPLATTERSHOT_JR_ID, CUSTOM_SPLATTERSHOT_JR_ID].includes(weaponSplId)) {
		return 1.1;
	}

	return 1;
}

function specialPoint({
	abilityPoints,
	mainWeaponParams,
}: StatFunctionInput): AnalyzedBuild["stats"]["specialPoint"] {
	const SPECIAL_POINT_ABILITY = "SCU";

	const { effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints,
			ability: SPECIAL_POINT_ABILITY,
		}),
		key: "IncreaseRt_Special",
		weapon: mainWeaponParams,
	});

	return {
		baseValue: mainWeaponParams.SpecialPoint,
		modifiedBy: SPECIAL_POINT_ABILITY,
		value: Math.ceil(mainWeaponParams.SpecialPoint / effect),
	};
}

function tenacitySecondsToSpecial({
	mainWeaponParams,
	mainOnlyAbilities,
}: StatFunctionInput): AnalyzedBuild["stats"]["tenacitySecondsToSpecial"] {
	if (!mainOnlyAbilities.includes("T")) return;

	// Special Charge Up does not affect Tenacity's fill rate, so the unmodified points are used
	const secondsToSpecial = (playerDeficit: TenacityPlayerDeficit) =>
		R.round(
			mainWeaponParams.SpecialPoint /
				TENACITY_SPECIAL_POINTS_PER_SECOND[playerDeficit],
			2,
		);

	return {
		1: secondsToSpecial(1),
		2: secondsToSpecial(2),
		3: secondsToSpecial(3),
	};
}

const OWN_RESPAWN_PUNISHER_EXTRA_SPECIAL_LOST = 0.225;
const ENEMY_RESPAWN_PUNISHER_EXTRA_SPECIAL_LOST = 0.15;
const RESPAWN_PUNISHER_SPECIAL_SAVER_AP_RATE = 0.7;
const RESPAWN_PUNISHER_QUICK_RESPAWN_AP_RATE = 0.15;
function specialLost(
	{
		abilityPoints,
		mainWeaponParams,
		mainOnlyAbilities,
		hasTacticooler,
	}: StatFunctionInput,
	splattedByRP = false,
): AnalyzedBuild["stats"]["specialPoint"] {
	const SPECIAL_SAVED_AFTER_DEATH_ABILITY = "SS";
	const hasRespawnPunisher = mainOnlyAbilities.includes("RP");
	const extraSpecialLost = hasRespawnPunisher
		? OWN_RESPAWN_PUNISHER_EXTRA_SPECIAL_LOST
		: 0;

	const specialSavedAfterDeathForDisplay = (ratio: number) =>
		Number(((1.0 - ratio) * 100).toFixed(2));

	const ap = apFromMap({
		abilityPoints,
		ability: SPECIAL_SAVED_AFTER_DEATH_ABILITY,
	});
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: splattedByRP
			? apAfterRespawnPunish({
					ap,
					hasTacticooler,
					rate: RESPAWN_PUNISHER_SPECIAL_SAVER_AP_RATE,
				})
			: ap,
		key: "SpecialGaugeRt_Restart",
		weapon: mainWeaponParams,
	});

	const splattedByExtraPenalty = splattedByRP
		? ENEMY_RESPAWN_PUNISHER_EXTRA_SPECIAL_LOST
		: 0;

	return {
		baseValue: specialSavedAfterDeathForDisplay(
			baseEffect - splattedByExtraPenalty,
		),
		value: specialSavedAfterDeathForDisplay(
			effect - splattedByExtraPenalty - extraSpecialLost,
		),
		modifiedBy: [SPECIAL_SAVED_AFTER_DEATH_ABILITY, "RP"],
	};
}

/** Being splatted by Respawn Punisher cuts the victim's Quick Respawn and Special Saver AP, unless Tacticooler is active */
function apAfterRespawnPunish({
	ap,
	hasTacticooler,
	rate,
}: {
	ap: number;
	hasTacticooler: boolean;
	rate: number;
}) {
	return hasTacticooler ? ap : Math.ceil(ap * rate);
}

function subWeaponInkConsumptionPercentage(args: StatFunctionInput) {
	return {
		modifiedBy: "ISS" as const,
		baseValue: R.round(
			(args.subWeaponParams.InkConsume * 100) / inkTankSize(args.weaponSplId),
			2,
		),
		value: R.round(
			// + 0.0045 forces e.g. 50.0005 to round up, else it shows 50% as if two subs fit
			(subWeaponConsume(args).inkConsume * 100 + 0.0045) /
				inkTankSize(args.weaponSplId),
			2,
		),
	};
}

export function fullInkTankOptions(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["fullInkTankOptions"] {
	const result: AnalyzedBuild["stats"]["fullInkTankOptions"] = [];

	const { inkConsume: subWeaponInkConsume, maxSubsFromFullInkTank } =
		subWeaponConsume(args);

	for (
		let subsFromFullInkTank = 0;
		subsFromFullInkTank <= maxSubsFromFullInkTank;
		subsFromFullInkTank++
	) {
		for (const type of INK_CONSUME_TYPES) {
			const mainWeaponInkConsume = mainWeaponInkConsumeByType({
				type,
				...args,
			});

			if (typeof mainWeaponInkConsume !== "number") continue;

			result.push({
				id: nanoid(),
				subsUsed: subsFromFullInkTank,
				type,
				value: cutToNDecimalPlaces(
					(inkTankSize(args.weaponSplId) -
						subWeaponInkConsume * subsFromFullInkTank) /
						mainWeaponInkConsume,
				),
			});
		}
	}

	return result;
}

function effectToRounded(effect: number, decimals = 3) {
	return Number(effect.toFixed(decimals));
}

function subWeaponConsume({
	mainWeaponParams,
	subWeaponParams,
	abilityPoints,
	weaponSplId,
}: StatFunctionInput) {
	const { effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints,
			ability: "ISS",
		}),
		key: `ConsumeRt_Sub_Lv${subWeaponParams.SubInkSaveLv}`,
		weapon: mainWeaponParams,
	});

	const inkConsume = subWeaponParams.InkConsume;

	const inkConsumeAfterISS = inkConsume * effect;

	return {
		inkConsume: inkConsumeAfterISS,
		maxSubsFromFullInkTank: Math.floor(
			inkTankSize(weaponSplId) / inkConsumeAfterISS,
		),
	};
}

function mainWeaponInkConsumptionPercentages(
	args: StatFunctionInput,
): MainWeaponInkConsumptionStats {
	const result: MainWeaponInkConsumptionStats = {};

	for (const type of INK_CONSUME_TYPES) {
		const baseInkConsume = mainWeaponInkConsumeByType({
			...args,
			abilityPoints: new Map(),
			type,
		});

		if (typeof baseInkConsume !== "number") continue;

		const inkConsume = mainWeaponInkConsumeByType({ ...args, type });
		invariant(typeof inkConsume === "number");

		result[`mainWeaponInkConsumptionPercentage_${type}`] = {
			baseValue: R.round(
				(baseInkConsume * 100) / inkTankSize(args.weaponSplId),
				2,
			),
			value: R.round((inkConsume * 100) / inkTankSize(args.weaponSplId), 2),
			modifiedBy: "ISM",
		};
	}

	return result;
}

function mainWeaponRollSeconds({
	mainWeaponParams,
	abilityPoints,
	weaponSplId,
}: StatFunctionInput): AnalyzedBuild["stats"]["mainWeaponRollSeconds"] {
	const inkConsumePerFrame =
		mainWeaponParams.InkConsumeMaxPerFrame_WeaponRollParam;
	if (typeof inkConsumePerFrame !== "number") return;

	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints,
			ability: "ISM",
		}),
		key: "ConsumeRt_Main",
		weapon: mainWeaponParams,
	});

	const rollFrames = (consumeRate: number) =>
		inkTankSize(weaponSplId) / (inkConsumePerFrame * consumeRate);

	return {
		baseValue: framesToSeconds(rollFrames(baseEffect)),
		value: framesToSeconds(rollFrames(effect)),
		modifiedBy: "ISM",
	};
}

function mainWeaponInkConsumeByType({
	mainWeaponParams,
	abilityPoints,
	type,
}: {
	type: InkConsumeType;
} & StatFunctionInput) {
	const { effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints,
			ability: "ISM",
		}),
		key: "ConsumeRt_Main",
		weapon: mainWeaponParams,
	});

	// the keys are mutually exclusive, a weapon's params only ever define one of them
	for (const key of inkConsumeTypeToParamsKeys(type)) {
		const value = mainWeaponParams[key];

		if (typeof value === "number") {
			return value * effect;
		}
	}

	// not all weapons have all ink consume types (a blaster has no dodge roll)
	return;
}

function inkConsumeTypeToParamsKeys(
	type: InkConsumeType,
): Array<keyof MainWeaponParams> {
	switch (type) {
		case "NORMAL":
			return ["InkConsume", "InkConsume_WeaponShelterShotgunParam"];
		case "SWING":
			return ["InkConsume_SwingParam", "InkConsume_WeaponSwingParam"];
		case "SLOSH":
			return ["InkConsumeSlosher"];
		case "SECONDARY_MODE":
			return ["InkConsumeVariable"];
		case "TAP_SHOT":
			return ["InkConsumeMinCharge"];
		case "FULL_CHARGE":
			return ["InkConsumeFullCharge", "InkConsumeFullCharge_ChargeParam"];
		case "SPLATLING_CHARGE":
			return ["InkConsumeFullChargeSplatling"];
		case "HORIZONTAL_SWING":
			return ["InkConsume_WeaponWideSwingParam"];
		case "VERTICAL_SWING":
			return ["InkConsume_WeaponVerticalSwingParam"];
		case "DUALIE_ROLL":
			return ["InkConsume_SideStepParam"];
		case "SHIELD_LAUNCH":
			return ["InkConsumeUmbrella_WeaponShelterCanopyParam"];
		default: {
			assertUnreachable(type);
		}
	}
}

const damageTypeToParamsKey: Record<
	DamageType,
	| keyof MainWeaponParams
	| keyof SubWeaponParams
	| keyof SpecialWeaponParams
	| Array<
			keyof MainWeaponParams | keyof SubWeaponParams | keyof SpecialWeaponParams
	  >
> = {
	NORMAL_MIN: "DamageParam_ValueMin",
	NORMAL_MAX: "DamageParam_ValueMax",
	NORMAL_MAX_FULL_CHARGE: "DamageParam_ValueFullChargeMax",
	TURRET_MAX: "DamageLapOverParam_ValueMax",
	TURRET_MIN: "DamageLapOverParam_ValueMin",
	SECONDARY_MODE_MAX: "Variable_Damage_ValueMax",
	SECONDARY_MODE_MIN: "Variable_Damage_ValueMin",
	DIRECT: "DamageParam_ValueDirect",
	DIRECT_MIN: "DamageParam_ValueDirectMin",
	DIRECT_MAX: "DamageParam_ValueDirectMax",
	DIRECT_SECONDARY_MIN: "DamageParam_Secondary_ValueDirectMin",
	DIRECT_SECONDARY_MAX: "DamageParam_Secondary_ValueDirectMax",
	DISTANCE: ["BlastParam_DistanceDamage", "DistanceDamage_BlastParamArray"],
	DISTANCE_JUMP: "BlastJumpParam_DistanceDamage",
	SPLASH: ["BlastParam_SplashDamage", "DistanceDamage_SplashBlastParam"],
	SPLASH_MIN: "SwingUnitGroupParam_DamageParam_DamageMinValue",
	SPLASH_MAX: "SwingUnitGroupParam_DamageParam_DamageMaxValue",
	SPLASH_HORIZONTAL_MIN: "WideSwingUnitGroupParam_DamageParam_DamageMinValue",
	SPLASH_HORIZONTAL_MAX: "WideSwingUnitGroupParam_DamageParam_DamageMaxValue",
	SPLASH_VERTICAL_MIN: "VerticalSwingUnitGroupParam_DamageParam_DamageMinValue",
	SPLASH_VERTICAL_MAX: "VerticalSwingUnitGroupParam_DamageParam_DamageMaxValue",
	ROLL_OVER: "BodyParam_Damage",
	FULL_CHARGE: "DamageParam_ValueFullCharge",
	MAX_CHARGE: "DamageParam_ValueMaxCharge",
	TAP_SHOT: "DamageParam_ValueMinCharge",
	SPLATANA_VERTICAL: "DamageParam_SplatanaVertical",
	SPLATANA_VERTICAL_DIRECT: "DamageParam_SplatanaVerticalDirect",
	SPLATANA_HORIZONTAL: "DamageParam_SplatanaHorizontal",
	SPLATANA_HORIZONTAL_DIRECT: "DamageParam_SplatanaHorizontalDirect",
	BOMB_NORMAL: "DistanceDamage",
	BOMB_DIRECT: ["DirectDamage", "DistanceDamage_BlastParamChase"],
	WAVE: "WaveDamage",
	SPECIAL_MAX_CHARGE: "ExhaleBlastParamMaxChargeDistanceDamage",
	SPECIAL_MIN_CHARGE: "ExhaleBlastParamMinChargeDistanceDamage",
	SPECIAL_INHALE: "InhaleDamage",
	SPECIAL_SWING: "SwingDamage",
	SPECIAL_THROW: "ThrowDamage",
	SPECIAL_THROW_DIRECT: "ThrowDirectDamage",
	SPECIAL_BULLET_MAX: "BulletDamageMax",
	SPECIAL_BULLET_MIN: "BulletDamageMin",
	SPECIAL_SPLASH_MAX: "SplashDamageMax",
	SPECIAL_SPLASH_MIN: "SplashDamageMin",
	SPECIAL_CANNON: "CannonDamage",
	SPECIAL_BUMP: "BumpDamage",
	SPECIAL_JUMP: "JumpDamage",
	SPECIAL_TICK: "TickDamage",
	// Virtual damage type for comp-analyzer, calculated from other damages
	COMBO: [],
};

function damages(args: StatFunctionInput): AnalyzedBuild["stats"]["damages"] {
	const result: AnalyzedBuild["stats"]["damages"] = [];

	for (const type of DAMAGE_TYPE) {
		for (const key of [damageTypeToParamsKey[type]].flat()) {
			const value = args.mainWeaponParams[key as keyof MainWeaponParams];

			if (Array.isArray(value)) {
				for (const subValue of (
					value as Array<DistanceDamage | DistanceDamage[]>
				).flat()) {
					result.push({
						type,
						value: subValue.Damage / 10,
						distance: subValue.Distance,
						id: nanoid(),
						multiShots: weaponIdToMultiShotCount(args.weaponSplId),
					});
				}

				continue;
			}

			if (typeof value !== "number") continue;

			const hitsToSplat = shotsToSplat({
				value,
				type,
				multiShots: weaponIdToMultiShotCount(args.weaponSplId),
			});

			result.push({
				id: nanoid(),
				type,
				value: value / 10,
				shotsToSplat: hitsToSplat,
				secondsToSplat: hitsToSplat
					? secondsToSplat({ value, mainWeaponParams: args.mainWeaponParams })
					: undefined,
				multiShots: weaponIdToMultiShotCount(args.weaponSplId),
			});
		}
	}

	return result;
}

const NOZZLENOSE_BURST_SIZE = 3;
/** Time from the first hit to the splatting one when holding fire and every shot hits, travel time not included */
function secondsToSplat({
	value,
	mainWeaponParams,
}: {
	value: number;
	mainWeaponParams: MainWeaponParams;
}) {
	const { RepeatFrame, TripleShotSpanFrame } = mainWeaponParams;
	if (!RepeatFrame) return;

	const shotsAfterFirst = Math.ceil(1000 / value) - 1;
	if (!TripleShotSpanFrame) {
		return framesToSeconds(shotsAfterFirst * RepeatFrame);
	}

	const burstFrames =
		(NOZZLENOSE_BURST_SIZE - 1) * RepeatFrame + TripleShotSpanFrame;

	return framesToSeconds(
		Math.floor(shotsAfterFirst / NOZZLENOSE_BURST_SIZE) * burstFrames +
			(shotsAfterFirst % NOZZLENOSE_BURST_SIZE) * RepeatFrame,
	);
}

/** Shots per second when holding fire, a Nozzlenose's pause between bursts averaged in */
function shotsPerSecond({
	repeatFrame,
	tripleShotSpanFrame,
}: {
	repeatFrame?: number;
	tripleShotSpanFrame?: number;
}) {
	if (!repeatFrame) return;

	const framesPerCycle = tripleShotSpanFrame
		? (NOZZLENOSE_BURST_SIZE - 1) * repeatFrame + tripleShotSpanFrame
		: repeatFrame;
	const shotsPerCycle = tripleShotSpanFrame ? NOZZLENOSE_BURST_SIZE : 1;

	return R.round((shotsPerCycle * 60) / framesPerCycle, 2);
}

function specialWeaponDamages(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialWeaponDamages"] {
	const result: AnalyzedBuild["stats"]["specialWeaponDamages"] = [];
	const distanceRate = specialDamageDistance(args)?.value ?? 1;

	for (const type of DAMAGE_TYPE) {
		for (const key of [damageTypeToParamsKey[type]].flat()) {
			const value = args.specialWeaponParams[key as keyof SpecialWeaponParams];

			if (Array.isArray(value)) {
				for (const subValue of value.flat()) {
					result.push({
						type,
						value: subValue.Damage / 10,
						distance: R.round(subValue.Distance * distanceRate, 2),
						id: nanoid(),
						multiShots: weaponIdToMultiShotCount(args.weaponSplId),
					});
				}

				continue;
			}

			if (typeof value !== "number") continue;

			result.push({
				id: nanoid(),
				type,
				value: value / 10,
				shotsToSplat: shotsToSplat({
					value,
					type,
					multiShots: weaponIdToMultiShotCount(args.weaponSplId),
				}),
				multiShots: weaponIdToMultiShotCount(args.weaponSplId),
			});
		}
	}

	// Artifically combined damages
	if (args.mainWeaponParams.specialWeaponId === ZIPCASTER_ID) {
		result.unshift({
			id: nanoid(),
			distance: 0,
			value: R.sum(result.map((v) => v.value)),
			type: result[0].type,
		});
	}
	if (args.mainWeaponParams.specialWeaponId === CRAB_TANK_ID) {
		const cannonDamages = result.filter((d) => d.type === "SPECIAL_CANNON");
		const firstCannonDamageIdx = result.findIndex(
			(d) => d.type === "SPECIAL_CANNON",
		);

		result.splice(firstCannonDamageIdx, 0, {
			id: nanoid(),
			distance: 0,
			value: R.sum(cannonDamages.map((v) => v.value)),
			type: "COMBO",
		});
	}

	return result;
}

function shotsToSplat({
	value,
	type,
	multiShots,
}: {
	value: number;
	type: DamageType;
	multiShots?: number;
}) {
	if (!["NORMAL_MAX", "NORMAL_MAX_FULL_CHARGE", "DIRECT"].includes(type)) {
		return;
	}

	const multiplier = multiShots ? multiShots : 1;

	return Math.ceil(1000 / (value * multiplier));
}

function subWeaponDefenseDamages(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["subWeaponDefenseDamages"] {
	const result: AnalyzedBuild["stats"]["subWeaponDefenseDamages"] = [];

	const abilityPoints = apFromMap({
		ability: "SRU",
		abilityPoints: args.abilityPoints,
	});

	for (const id of subWeaponIds) {
		const params = weaponParams().subWeapons[id];

		for (const type of DAMAGE_TYPE) {
			for (const key of [damageTypeToParamsKey[type]].flat()) {
				const value = params[key as keyof SubWeaponParams];

				if (Array.isArray(value)) {
					let arrayValues: AnalyzedBuild["stats"]["subWeaponDefenseDamages"] =
						[];
					for (const subValue of value.flat()) {
						arrayValues.push({
							type,
							baseValue: subValue.Damage / 10,
							value: subWeaponDamageValue({
								baseValue: subValue.Damage / 10,
								subWeaponId: id,
								abilityPoints,
								params: args.subWeaponParams,
							}),
							distance: subValue.Distance,
							id: nanoid(),
							subWeaponId: id,
						});
					}

					// Burst Bomb direct hit = contact damage + the closest blast
					if (id === BURST_BOMB_ID && typeof params.DirectDamage === "number") {
						const contactBaseValue = params.DirectDamage / 10;
						const closestBlast = R.firstBy(arrayValues, [
							(v) => v.baseValue,
							"desc",
						]);
						invariant(closestBlast, "Burst Bomb has no blast damage");

						arrayValues.unshift({
							id: nanoid(),
							subWeaponId: id,
							distance: 0,
							baseValue: contactBaseValue + closestBlast.baseValue,
							value: cutToNDecimalPlaces(
								subWeaponDamageValue({
									baseValue: contactBaseValue,
									subWeaponId: id,
									abilityPoints,
									params: args.subWeaponParams,
								}) + closestBlast.value,
								1,
							),
							type: "BOMB_DIRECT",
						});
					}

					// Flatten many values into one
					if (id === FIZZY_BOMB_ID || id === CURLING_BOMB_ID) {
						const allArrayValues = arrayValues.sort(
							(a, b) => a.baseValue - b.baseValue,
						);
						const firstHalfValues = allArrayValues.slice(
							0,
							allArrayValues.length / 2,
						);
						const secondHalfValues = allArrayValues.slice(
							allArrayValues.length / 2,
						);

						arrayValues = [
							{
								id: nanoid(),
								subWeaponId: id,
								distance: [
									Math.min(
										...secondHalfValues.map(
											(halfValue) => halfValue.distance as number,
										),
									),
									Math.max(
										...secondHalfValues.map(
											(halfValue) => halfValue.distance as number,
										),
									),
								],
								baseValue: secondHalfValues[0].baseValue,
								value: secondHalfValues[0].value,
								type,
							},
							{
								id: nanoid(),
								subWeaponId: id,
								distance: [
									Math.min(
										...firstHalfValues.map(
											(halfValue) => halfValue.distance as number,
										),
									),
									Math.max(
										...firstHalfValues.map(
											(halfValue) => halfValue.distance as number,
										),
									),
								],
								baseValue: firstHalfValues[0].baseValue,
								value: firstHalfValues[0].value,
								type,
							},
						];
					}

					result.push(...arrayValues);

					continue;
				}

				if (typeof value !== "number") continue;
				// only part of its direct hit, combined with the blast above
				if (id === BURST_BOMB_ID && key === "DirectDamage") continue;

				result.push({
					id: nanoid(),
					type,
					baseValue: value / 10,
					value: subWeaponDamageValue({
						baseValue: value / 10,
						subWeaponId: id,
						abilityPoints,
						params: args.subWeaponParams,
					}),
					subWeaponId: id,
					distance: 0,
				});
			}
		}
	}

	return result;
}

function subWeaponIdToEffectKey(
	subWeaponId: SubWeaponId,
): keyof typeof abilityValuesJson {
	switch (subWeaponId) {
		case SPLAT_BOMB_ID:
		case SUCTION_BOMB_ID:
		case CURLING_BOMB_ID:
		case AUTO_BOMB_ID:
		case INK_MINE_ID:
		case TORPEDO_ID:
			return "DamageRt_BombH";
		case BURST_BOMB_ID:
		case FIZZY_BOMB_ID:
			return "DamageRt_BombL";
		case ANGLE_SHOOTER_ID:
			return "DamageRt_LineMarker";
		case SPRINKLER_ID:
			return "DamageRt_Sprinkler";
		case SPLASH_WALL_ID:
			return "DamageRt_Shield";
		default:
			throw new Error(
				`No damage rate for the sub weapon with id: ${subWeaponId}`,
			);
	}
}

export function subWeaponDamageValue({
	baseValue,
	subWeaponId,
	abilityPoints,
	params,
}: {
	baseValue: number;
	subWeaponId: SubWeaponId;
	params: SubWeaponParams;
	abilityPoints: number;
}): number {
	// lethal damage cannot be lowered
	if (baseValue >= 100) return baseValue;

	const { effect } = abilityPointsToEffects({
		abilityPoints,
		key: subWeaponIdToEffectKey(subWeaponId),
		weapon: params,
	});

	// Lean: The HP are ints between 0 and 1000 consistently
	return cutToNDecimalPlaces(baseValue * effect, 1);
}

const framesToSeconds = (frames: number) =>
	effectToRounded(Math.ceil(frames) / 60);
const optionalFramesToSeconds = (frames: number | undefined) =>
	typeof frames === "number" ? framesToSeconds(frames) : undefined;
function squidFormInkRecoverySeconds(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["squidFormInkRecoverySeconds"] {
	const SQUID_FORM_INK_RECOVERY_SECONDS_ABILITY = "IRU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SQUID_FORM_INK_RECOVERY_SECONDS_ABILITY,
		}),
		key: "InkRecoverFrm_Stealth",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: framesToSeconds(baseEffect * inkTankSize(args.weaponSplId)),
		value: framesToSeconds(effect * inkTankSize(args.weaponSplId)),
		modifiedBy: SQUID_FORM_INK_RECOVERY_SECONDS_ABILITY,
	};
}

function humanoidFormInkRecoverySeconds(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["humanoidFormInkRecoverySeconds"] {
	const HUMANOID_FORM_INK_RECOVERY_SECONDS_ABILITY = "IRU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: HUMANOID_FORM_INK_RECOVERY_SECONDS_ABILITY,
		}),
		key: "InkRecoverFrm_Std",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: framesToSeconds(baseEffect * inkTankSize(args.weaponSplId)),
		value: framesToSeconds(effect * inkTankSize(args.weaponSplId)),
		modifiedBy: HUMANOID_FORM_INK_RECOVERY_SECONDS_ABILITY,
	};
}

const RUN_SPEED_ABILITY = "RSU";
function runSpeed(args: StatFunctionInput): AnalyzedBuild["stats"]["runSpeed"] {
	const { baseEffect, effect } = runSpeedEffects(
		args,
		args.mainWeaponParams.WeaponSpeedType,
	);

	return {
		baseValue: effectToRounded(baseEffect * 10),
		value: effectToRounded(effect * 10),
		modifiedBy: RUN_SPEED_ABILITY,
	};
}

// holding the Rainmaker heavyweights run like middleweights
function runSpeedHoldingRainmaker(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["runSpeedHoldingRainmaker"] {
	const { baseEffect, effect } = runSpeedEffects(
		args,
		rainmakerSpeedType(args.mainWeaponParams.WeaponSpeedType),
	);

	return {
		baseValue: effectToRounded(
			baseEffect * 10 * RAINMAKER_SPEED_PENALTY_MODIFIER,
		),
		value: effectToRounded(effect * 10 * RAINMAKER_SPEED_PENALTY_MODIFIER),
		modifiedBy: RUN_SPEED_ABILITY,
	};
}

function runSpeedEffects(
	args: StatFunctionInput,
	speedType: MainWeaponParams["WeaponSpeedType"],
) {
	return abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: RUN_SPEED_ABILITY,
		}),
		key: `MoveVel_Human${speedTypeToKeySuffix(speedType)}`,
		weapon: args.mainWeaponParams,
	});
}

function rainmakerSpeedType(speedType: MainWeaponParams["WeaponSpeedType"]) {
	return speedType === "Slow" ? undefined : speedType;
}

function speedTypeToKeySuffix(speedType: MainWeaponParams["WeaponSpeedType"]) {
	if (speedType === "Fast") return "_Fast";
	if (speedType === "Slow") return "_Slow";

	return "";
}

function runSpeedInEnemyInk(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["runSpeedInEnemyInk"] {
	const RUN_SPEED_IN_ENEMY_INK_ABILITY = "RES";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: RUN_SPEED_IN_ENEMY_INK_ABILITY,
		}),
		key: "OpInk_MoveVel",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: effectToRounded(baseEffect * 10),
		value: effectToRounded(effect * 10),
		modifiedBy: RUN_SPEED_IN_ENEMY_INK_ABILITY,
	};
}

function jumpHeightInEnemyInk(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["jumpHeightInEnemyInk"] {
	const JUMP_HEIGHT_IN_ENEMY_INK_ABILITY = "RES";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: JUMP_HEIGHT_IN_ENEMY_INK_ABILITY,
		}),
		key: "OpInk_JumpVel",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: effectToRounded(baseEffect * 10),
		value: effectToRounded(effect * 10),
		modifiedBy: JUMP_HEIGHT_IN_ENEMY_INK_ABILITY,
	};
}

function shootingRunSpeed(
	args: StatFunctionInput,
	keyName:
		| "MoveSpeed"
		| "MoveSpeed_Charge"
		| "MoveSpeedFullCharge"
		| "MoveSpeedVariable",
): AnalyzedBuild["stats"]["shootingRunSpeed"] {
	const SHOOTING_RUN_SPEED_ABILITY = "RSU";
	const moveSpeed = args.mainWeaponParams[keyName];

	if (!moveSpeed) return;

	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SHOOTING_RUN_SPEED_ABILITY,
		}),
		key: "MoveVelRt_Shot",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: effectToRounded(moveSpeed * baseEffect * 10),
		value: effectToRounded(moveSpeed * effect * 10),
		modifiedBy: SHOOTING_RUN_SPEED_ABILITY,
	};
}

const NINJA_SQUID_SWIM_SPEED_MULTIPLIER = 0.9;
const SWIM_SPEED_ABILITY = "SSU";
function swimSpeed(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["swimSpeed"] {
	const { baseEffect, effect } = swimSpeedEffects(
		args,
		args.mainWeaponParams.WeaponSpeedType,
	);

	const ninjaSquidMultiplier = args.mainOnlyAbilities.includes("NS")
		? NINJA_SQUID_SWIM_SPEED_MULTIPLIER
		: 1;

	return {
		baseValue: effectToRounded(baseEffect * 10),
		value: effectToRounded(effect * 10 * ninjaSquidMultiplier),
		modifiedBy: [SWIM_SPEED_ABILITY, "NS"],
	};
}

// holding the Rainmaker heavyweights swim like middleweights and Ninja Squid has no effect
function swimSpeedHoldingRainmaker(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["swimSpeedHoldingRainmaker"] {
	const { baseEffect, effect } = swimSpeedEffects(
		args,
		rainmakerSpeedType(args.mainWeaponParams.WeaponSpeedType),
	);

	return {
		baseValue: effectToRounded(
			baseEffect * 10 * RAINMAKER_SPEED_PENALTY_MODIFIER,
		),
		value: effectToRounded(effect * 10 * RAINMAKER_SPEED_PENALTY_MODIFIER),
		modifiedBy: SWIM_SPEED_ABILITY,
	};
}

function swimSpeedEffects(
	args: StatFunctionInput,
	speedType: MainWeaponParams["WeaponSpeedType"],
) {
	return abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SWIM_SPEED_ABILITY,
		}),
		key: `MoveVel_Stealth${speedTypeToKeySuffix(speedType)}`,
		weapon: args.mainWeaponParams,
	});
}

const RESPAWN_CHASE_FRAME = 150;
const OWN_RESPAWN_PUNISHER_EXTRA_RESPAWN_FRAMES = 68;
const ENEMY_RESPAWN_PUNISHER_EXTRA_RESPAWN_FRAMES = 45;
const SPLATOON_3_FASTER_RESPAWN = 60;
function respawnTime(
	args: StatFunctionInput,
	splattedByRP = false,
): AnalyzedBuild["stats"]["quickRespawnTime"] {
	const QUICK_RESPAWN_TIME_ABILITY = "QR";
	const hasRespawnPunisher = args.mainOnlyAbilities.includes("RP");

	const ap = apFromMap({
		abilityPoints: args.abilityPoints,
		ability: QUICK_RESPAWN_TIME_ABILITY,
	});
	const abilityPoints = splattedByRP
		? apAfterRespawnPunish({
				ap,
				hasTacticooler: args.hasTacticooler,
				rate: RESPAWN_PUNISHER_QUICK_RESPAWN_AP_RATE,
			})
		: ap;

	const chase = abilityPointsToEffects({
		abilityPoints,
		key: "Dying_ChaseFrm",
		weapon: args.mainWeaponParams,
	});
	const around = abilityPointsToEffects({
		abilityPoints,
		key: "Dying_AroundFrm",
		weapon: args.mainWeaponParams,
	});

	const ownRPExtraFrames = hasRespawnPunisher
		? OWN_RESPAWN_PUNISHER_EXTRA_RESPAWN_FRAMES
		: 0;

	const splattedByExtraFrames = splattedByRP
		? ENEMY_RESPAWN_PUNISHER_EXTRA_RESPAWN_FRAMES
		: 0;

	return {
		baseValue: framesToSeconds(
			RESPAWN_CHASE_FRAME +
				Math.trunc(chase.baseEffect) +
				splattedByExtraFrames +
				Math.trunc(around.baseEffect) -
				SPLATOON_3_FASTER_RESPAWN,
		),
		value: framesToSeconds(
			RESPAWN_CHASE_FRAME +
				Math.trunc(chase.effect) +
				Math.trunc(around.effect) +
				splattedByExtraFrames +
				ownRPExtraFrames -
				SPLATOON_3_FASTER_RESPAWN,
		),
		modifiedBy: [QUICK_RESPAWN_TIME_ABILITY, "RP"],
	};
}

function superJumpTimeGroundFrames(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["superJumpTimeGroundFrames"] {
	const SUPER_JUMP_TIME_GROUND_ABILITY = "QSJ";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUPER_JUMP_TIME_GROUND_ABILITY,
		}),
		key: "SuperJump_ChargeFrm",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: Math.trunc(baseEffect),
		value: Math.trunc(effect),
		modifiedBy: SUPER_JUMP_TIME_GROUND_ABILITY,
	};
}

const STEALTH_JUMP_EXTRA_FRAMES = 60;
function superJumpTimeTotal(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["superJumpTimeTotal"] {
	const SUPER_JUMP_TIME_TOTAL_ABILITY = "QSJ";
	const hasStealthJump = args.mainOnlyAbilities.includes("SJ");
	const stealthJumpExtraFrames = hasStealthJump ? STEALTH_JUMP_EXTRA_FRAMES : 0;

	const charge = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUPER_JUMP_TIME_TOTAL_ABILITY,
		}),
		key: "SuperJump_ChargeFrm",
		weapon: args.mainWeaponParams,
	});
	const move = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUPER_JUMP_TIME_TOTAL_ABILITY,
		}),
		key: "SuperJump_MoveFrm",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: framesToSeconds(
			Math.trunc(charge.baseEffect) + Math.trunc(move.baseEffect),
		),
		value: framesToSeconds(
			Math.trunc(charge.effect) +
				Math.trunc(move.effect) +
				stealthJumpExtraFrames,
		),
		modifiedBy: [SUPER_JUMP_TIME_TOTAL_ABILITY, "SJ"],
	};
}

function shotSpreadAir(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["shotSpreadAir"] {
	return jumpingShotSpread({
		args,
		groundSpread: args.mainWeaponParams.Stand_DegSwerve,
		jumpSpread: args.mainWeaponParams.Jump_DegSwerve,
	});
}

function shotAutofireSpreadAir(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["shotAutofireSpreadAir"] {
	return jumpingShotSpread({
		args,
		groundSpread: args.mainWeaponParams.Variable_Stand_DegSwerve,
		jumpSpread: args.mainWeaponParams.Variable_Jump_DegSwerve,
	});
}

/** Jumping spread, a plain number when jumping adds no spread for Intensify Action to reduce */
function jumpingShotSpread({
	args,
	groundSpread,
	jumpSpread,
}: {
	args: StatFunctionInput;
	groundSpread?: number;
	jumpSpread?: number;
}): Stat | number | undefined {
	const SHOT_SPREAD_AIR_ABILITY = "IA";

	if (typeof jumpSpread !== "number" || typeof groundSpread !== "number") {
		return;
	}
	if (jumpSpread === groundSpread) return R.round(jumpSpread, 2);

	const { effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SHOT_SPREAD_AIR_ABILITY,
		}),
		key: "ReduceJumpSwerveRate",
		weapon: args.mainWeaponParams,
	});

	const extraSpread = jumpSpread - groundSpread;
	const reducedExtraSpread = extraSpread * (1 - effect);

	return {
		baseValue: R.round(jumpSpread, 2),
		value: R.round(reducedExtraSpread + groundSpread, 2),
		modifiedBy: SHOT_SPREAD_AIR_ABILITY,
	};
}

function squidSurgeChargeFrames(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["squidSurgeChargeFrames"] {
	const SQUID_SURGE_CHARGE_FRAMES_ABILITY = "IA";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SQUID_SURGE_CHARGE_FRAMES_ABILITY,
		}),
		key: "WallJumpChargeFrm",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: Math.ceil(baseEffect),
		value: Math.ceil(effect),
		modifiedBy: SQUID_SURGE_CHARGE_FRAMES_ABILITY,
	};
}

function squidRollSpeedRetained(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["squidRollSpeedRetained"] {
	const SQUID_ROLL_SPEED_RETAINED_ABILITY = "IA";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SQUID_ROLL_SPEED_RETAINED_ABILITY,
		}),
		key: "Somersault_MoveVelKd",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: effectToRounded(baseEffect * 100, 1),
		value: effectToRounded(effect * 100, 1),
		modifiedBy: SQUID_ROLL_SPEED_RETAINED_ABILITY,
	};
}

function damageTakenInEnemyInkPerSecond(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["damageTakenInEnemyInkPerSecond"] {
	const DAMAGE_TAKEN_IN_ENEMY_INK_ABILITY = "RES";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: DAMAGE_TAKEN_IN_ENEMY_INK_ABILITY,
		}),
		key: "OpInk_DamagePerFrame",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: effectToDamage(baseEffect) * 60,
		value: effectToDamage(effect) * 60,
		modifiedBy: DAMAGE_TAKEN_IN_ENEMY_INK_ABILITY,
	};
}

function enemyInkDamageLimit(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["enemyInkDamageLimit"] {
	const ENEMY_INK_DAMAGE_LIMIT_ABILITY = "RES";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: ENEMY_INK_DAMAGE_LIMIT_ABILITY,
		}),
		key: "OpInk_DamageLmt",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: effectToDamage(baseEffect),
		value: effectToDamage(effect),
		modifiedBy: ENEMY_INK_DAMAGE_LIMIT_ABILITY,
	};
}

function effectToDamage(effect: number) {
	// not sure where the 0.05 is coming from. Old analyzer had it as well so assuming it's correct.
	return Number((effect * 100 - 0.05).toFixed(1));
}

function framesBeforeTakingDamageInEnemyInk(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["framesBeforeTakingDamageInEnemyInk"] {
	const FRAMES_BEFORE_TAKING_DAMAGE_IN_ENEMY_INK_ABILITY = "RES";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: FRAMES_BEFORE_TAKING_DAMAGE_IN_ENEMY_INK_ABILITY,
		}),
		key: "OpInk_ArmorHP",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: Math.ceil(baseEffect),
		value: Math.ceil(effect),
		modifiedBy: FRAMES_BEFORE_TAKING_DAMAGE_IN_ENEMY_INK_ABILITY,
	};
}

const SUB_WEAPON_STATS = [
	{
		analyzedBuildKey: "subVelocity",
		abilityValuesKey: "SpawnSpeedZSpecUp",
		type: "SUB_VELOCITY",
	},
	{
		analyzedBuildKey: "subFirstPhaseDuration",
		abilityValuesKey: "PeriodFirst",
		type: "TIME",
	},
	{
		analyzedBuildKey: "subSecondPhaseDuration",
		abilityValuesKey: "PeriodSecond",
		type: "TIME",
	},
	{
		analyzedBuildKey: "subMarkingTimeInSeconds",
		abilityValuesKey: "MarkingFrameSubSpec",
		type: "TIME",
	},
	{
		analyzedBuildKey: "subMarkingRadius",
		abilityValuesKey: "SensorRadius",
		type: "NO_CHANGE",
	},
	{
		analyzedBuildKey: "subExplosionRadius",
		abilityValuesKey: "ExplosionRadius",
		type: "NO_CHANGE",
	},
	{ analyzedBuildKey: "subHp", abilityValuesKey: "MaxHP", type: "HP" },
] as const;
export function subStats(
	args: Pick<StatFunctionInput, "subWeaponParams" | "abilityPoints">,
) {
	const result: Partial<AnalyzedBuild["stats"]> = {};
	const SUB_STATS_KEY = "BRU";

	for (const { analyzedBuildKey, abilityValuesKey, type } of SUB_WEAPON_STATS) {
		if (!hasEffect({ key: abilityValuesKey, weapon: args.subWeaponParams })) {
			continue;
		}
		const { baseEffect, effect } = abilityPointsToEffects({
			abilityPoints: apFromMap({
				abilityPoints: args.abilityPoints,
				ability: SUB_STATS_KEY,
			}),
			key: abilityValuesKey,
			weapon: args.subWeaponParams,
		});

		const toValue = (rawEffect: number) => {
			switch (type) {
				case "NO_CHANGE":
					return R.round(rawEffect, 2);
				case "SUB_VELOCITY":
					return R.round(rawEffect, 3);
				case "HP":
					return R.round(hpDivided(rawEffect), 1);
				case "TIME":
					return framesToSeconds(rawEffect);
				default:
					assertUnreachable(type);
			}
		};

		result[analyzedBuildKey] = {
			baseValue: toValue(baseEffect),
			modifiedBy: SUB_STATS_KEY,
			value: toValue(effect),
		};
	}

	return result;
}

function subDefPointSensorMarkedTimeInSeconds(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["subDefPointSensorMarkedTimeInSeconds"] {
	const SUB_DEF_POINT_SENSOR_MARKED_TIME_IN_SECONDS_KEY = "SRU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUB_DEF_POINT_SENSOR_MARKED_TIME_IN_SECONDS_KEY,
		}),
		key: "MarkingTimeRt",
		weapon: args.mainWeaponParams,
	});

	const pointSensorParams = weaponParams().subWeapons[POINT_SENSOR_ID];

	const { baseEffect: markingTimeEffect } = abilityPointsToEffects({
		abilityPoints: 0,
		key: "MarkingFrameSubSpec",
		weapon: pointSensorParams,
	});

	return {
		baseValue: framesToSeconds(markedFrames(markingTimeEffect, baseEffect)),
		modifiedBy: SUB_DEF_POINT_SENSOR_MARKED_TIME_IN_SECONDS_KEY,
		value: framesToSeconds(markedFrames(markingTimeEffect, effect)),
	};
}

function subDefInkMineMarkedTimeInSeconds(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["subDefInkMineMarkedTimeInSeconds"] {
	const SUB_DEF_INK_MINE_MARKED_TIME_IN_SECONDS_KEY = "SRU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUB_DEF_INK_MINE_MARKED_TIME_IN_SECONDS_KEY,
		}),
		key: "MarkingTimeRt_Trap",
		weapon: args.mainWeaponParams,
	});

	const inkMineParams = weaponParams().subWeapons[INK_MINE_ID];

	const { baseEffect: markingTimeEffect } = abilityPointsToEffects({
		abilityPoints: 0,
		key: "MarkingFrameSubSpec",
		weapon: inkMineParams,
	});

	return {
		baseValue: framesToSeconds(markedFrames(markingTimeEffect, baseEffect)),
		modifiedBy: SUB_DEF_INK_MINE_MARKED_TIME_IN_SECONDS_KEY,
		value: framesToSeconds(markedFrames(markingTimeEffect, effect)),
	};
}

function subDefAngleShooterMarkedTimeInSeconds(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["subDefAngleShooterMarkedTimeInSeconds"] {
	const SUB_DEF_ANGLE_SHOOTER_MARKED_TIME_IN_SECONDS_KEY = "SRU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUB_DEF_ANGLE_SHOOTER_MARKED_TIME_IN_SECONDS_KEY,
		}),
		key: "MarkingTimeRt",
		weapon: args.mainWeaponParams,
	});

	const angleShooterParams = weaponParams().subWeapons[ANGLE_SHOOTER_ID];

	const { baseEffect: markingTimeEffect } = abilityPointsToEffects({
		abilityPoints: 0,
		key: "MarkingFrameSubSpec",
		weapon: angleShooterParams,
	});

	return {
		baseValue: framesToSeconds(markedFrames(markingTimeEffect, baseEffect)),
		modifiedBy: SUB_DEF_ANGLE_SHOOTER_MARKED_TIME_IN_SECONDS_KEY,
		value: framesToSeconds(markedFrames(markingTimeEffect, effect)),
	};
}

// the game multiplies in 32-bit floats and truncates, e.g. 300 frames * 0.1 is 30, not 29.99...
function markedFrames(markingFrames: number, markingTimeRate: number) {
	return Math.trunc(Math.fround(markingFrames * Math.fround(markingTimeRate)));
}

function subDefToxicMistMovementReduction(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["subDefToxicMistMovementReduction"] {
	const SUB_DEF_TOXIC_MIST_MOVEMENT_REDUCTION_KEY = "SRU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUB_DEF_TOXIC_MIST_MOVEMENT_REDUCTION_KEY,
		}),
		key: "MoveDownRt_PoisonMist",
		weapon: args.mainWeaponParams,
	});

	return {
		baseValue: R.round(baseEffect * 100, 2),
		value: R.round(effect * 100, 2),
		modifiedBy: SUB_DEF_TOXIC_MIST_MOVEMENT_REDUCTION_KEY,
	};
}

function subQsjBoost(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["subQsjBoost"] {
	if (
		!hasEffect({
			key: "SubSpecUpParam",
			weapon: args.subWeaponParams,
		})
	) {
		return;
	}

	const SUB_QSJ_BOOST_KEY = "BRU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SUB_QSJ_BOOST_KEY,
		}),
		key: "SubSpecUpParam",
		weapon: args.subWeaponParams,
	});

	// the boost is whole ability points
	return {
		baseValue: Math.trunc(baseEffect),
		value: Math.trunc(effect),
		modifiedBy: SUB_QSJ_BOOST_KEY,
	};
}

function specialDurationInSeconds(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialDurationInSeconds"] {
	if (
		!hasEffect({
			key: "SpecialDurationFrame",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_DURATION_IN_SECONDS_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_DURATION_IN_SECONDS_KEY,
		}),
		key: "SpecialDurationFrame",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: framesToSeconds(baseEffect),
		value: framesToSeconds(effect),
		modifiedBy: SPECIAL_DURATION_IN_SECONDS_KEY,
	};
}

function specialDamageDistance(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialDamageDistance"] {
	if (
		!hasEffect({
			key: "DistanceDamageDistanceRate",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_DAMAGE_DISTANCE_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_DAMAGE_DISTANCE_KEY,
		}),
		key: "DistanceDamageDistanceRate",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(baseEffect, 4),
		value: R.round(effect, 4),
		modifiedBy: SPECIAL_DAMAGE_DISTANCE_KEY,
	};
}

function specialPaintRadius(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialPaintRadius"] {
	for (const key of ["PaintRadius", "CrossPaintRadius"] as const) {
		if (!hasEffect({ key, weapon: args.specialWeaponParams })) {
			continue;
		}

		const SPECIAL_PAINT_RADIUS_KEY = "SPU";
		const { baseEffect, effect } = abilityPointsToEffects({
			abilityPoints: apFromMap({
				abilityPoints: args.abilityPoints,
				ability: SPECIAL_PAINT_RADIUS_KEY,
			}),
			key,
			weapon: args.specialWeaponParams,
		});

		return {
			baseValue: R.round(baseEffect, 4),
			value: R.round(effect, 4),
			modifiedBy: SPECIAL_PAINT_RADIUS_KEY,
		};
	}

	return;
}

export function specialFieldHp(
	args: Pick<StatFunctionInput, "specialWeaponParams" | "abilityPoints">,
): AnalyzedBuild["stats"]["specialFieldHp"] {
	if (!hasEffect({ key: "MaxFieldHP", weapon: args.specialWeaponParams })) {
		return;
	}

	const SPECIAL_FIELD_HP_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_FIELD_HP_KEY,
		}),
		key: "MaxFieldHP",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: Math.round(baseEffect / 10),
		value: Math.round(effect / 10),
		modifiedBy: SPECIAL_FIELD_HP_KEY,
	};
}

export function specialDeviceHp(
	args: Pick<StatFunctionInput, "specialWeaponParams" | "abilityPoints">,
): AnalyzedBuild["stats"]["specialDeviceHp"] {
	if (!hasEffect({ key: "MaxHP", weapon: args.specialWeaponParams })) {
		return;
	}

	const SPECIAL_DEVICE_HP_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_DEVICE_HP_KEY,
		}),
		key: "MaxHP",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: Math.round(hpDivided(baseEffect)),
		value: Math.round(hpDivided(effect)),
		modifiedBy: SPECIAL_DEVICE_HP_KEY,
	};
}

// GameParameters -> WeaponParam -> InkCapacityRt
const ZIPCASTER_INKTANK_SIZE = 1.5;

function specialHookInkConsumptionPercentage(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialHookInkConsumptionPercentage"] {
	if (
		!hasEffect({
			key: "InkConsume_Hook",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_HOOK_INK_CONSUMPTION_PERCENTAGE_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_HOOK_INK_CONSUMPTION_PERCENTAGE_KEY,
		}),
		key: "InkConsume_Hook",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round((baseEffect * 100) / ZIPCASTER_INKTANK_SIZE, 2),
		value: R.round((effect * 100) / ZIPCASTER_INKTANK_SIZE, 2),
		modifiedBy: SPECIAL_HOOK_INK_CONSUMPTION_PERCENTAGE_KEY,
	};
}

function specialInkConsumptionPerSecondPercentage(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialInkConsumptionPerSecondPercentage"] {
	if (
		!hasEffect({
			key: "InkConsume_PerSec",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_INK_CONSUMPTION_PER_SECOND_PERCENTAGE_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_INK_CONSUMPTION_PER_SECOND_PERCENTAGE_KEY,
		}),
		key: "InkConsume_PerSec",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round((baseEffect * 100) / ZIPCASTER_INKTANK_SIZE, 2),
		value: R.round((effect * 100) / ZIPCASTER_INKTANK_SIZE, 2),
		modifiedBy: SPECIAL_INK_CONSUMPTION_PER_SECOND_PERCENTAGE_KEY,
	};
}

function specialReticleRadius(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialReticleRadius"] {
	if (
		!hasEffect({
			key: "TargetInCircleRadius",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_RETICLE_RADIUS_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_RETICLE_RADIUS_KEY,
		}),
		key: "TargetInCircleRadius",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(baseEffect, 2),
		value: R.round(effect, 2),
		modifiedBy: SPECIAL_RETICLE_RADIUS_KEY,
	};
}

function specialThrowDistance(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialThrowDistance"] {
	if (
		!hasEffect({
			key: "SpawnSpeedZSpecUp",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_THROW_DISTANCE_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_THROW_DISTANCE_KEY,
		}),
		key: "SpawnSpeedZSpecUp",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(baseEffect, 2),
		value: R.round(effect, 2),
		modifiedBy: SPECIAL_THROW_DISTANCE_KEY,
	};
}

function specialMoveSpeed(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialMoveSpeed"] {
	if (
		!hasEffect({
			key: "MoveSpeed",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_MOVE_SPEED_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_MOVE_SPEED_KEY,
		}),
		key: "MoveSpeed",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(baseEffect, 4),
		value: R.round(effect, 4),
		modifiedBy: SPECIAL_MOVE_SPEED_KEY,
	};
}

function specialAutoChargeRate(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialAutoChargeRate"] {
	if (
		!hasEffect({
			key: "ChargeRateAutoPerFrame",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_AUTO_CHARGE_RATE_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_AUTO_CHARGE_RATE_KEY,
		}),
		key: "ChargeRateAutoPerFrame",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(baseEffect * 100, 2),
		value: R.round(effect * 100, 2),
		modifiedBy: SPECIAL_AUTO_CHARGE_RATE_KEY,
	};
}

function specialMaxRadius(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialMaxRadius"] {
	if (
		!hasEffect({
			key: "MaxRadius",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_MAX_RADIUS_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_MAX_RADIUS_KEY,
		}),
		key: "MaxRadius",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(baseEffect, 2),
		value: R.round(effect, 2),
		modifiedBy: SPECIAL_MAX_RADIUS_KEY,
	};
}

function specialRadiusRangeMax(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialRadiusRangeMax"] {
	if (
		!hasEffect({
			key: "RadiusMax",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_RADIUS_RANGE_KEY = "SPU";

	const radiusMax = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_RADIUS_RANGE_KEY,
		}),
		key: "RadiusMax",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(radiusMax.baseEffect, 2),
		value: R.round(radiusMax.effect, 2),
		modifiedBy: SPECIAL_RADIUS_RANGE_KEY,
	};
}
function specialRadiusRangeMin(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialRadiusRangeMin"] {
	if (
		!hasEffect({
			key: "RadiusMin",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_RADIUS_RANGE_KEY = "SPU";

	const radiusMin = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_RADIUS_RANGE_KEY,
		}),
		key: "RadiusMin",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: R.round(radiusMin.baseEffect, 2),
		value: R.round(radiusMin.effect, 2),
		modifiedBy: SPECIAL_RADIUS_RANGE_KEY,
	};
}

function specialPowerUpDuration(
	args: StatFunctionInput,
): AnalyzedBuild["stats"]["specialPowerUpDuration"] {
	if (
		!hasEffect({
			key: "PowerUpFrame",
			weapon: args.specialWeaponParams,
		})
	) {
		return;
	}

	const SPECIAL_POWER_UP_DURATION_KEY = "SPU";
	const { baseEffect, effect } = abilityPointsToEffects({
		abilityPoints: apFromMap({
			abilityPoints: args.abilityPoints,
			ability: SPECIAL_POWER_UP_DURATION_KEY,
		}),
		key: "PowerUpFrame",
		weapon: args.specialWeaponParams,
	});

	return {
		baseValue: framesToSeconds(baseEffect),
		value: framesToSeconds(effect),
		modifiedBy: SPECIAL_POWER_UP_DURATION_KEY,
	};
}

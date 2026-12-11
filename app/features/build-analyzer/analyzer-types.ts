import type {
	Ability,
	AbilityWithUnknown,
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import type {
	DAMAGE_TYPE,
	RANGE_VARIANT_KEYS,
	TENACITY_PLAYER_DEFICITS,
} from "./analyzer-constants";
import type { SPECIAL_EFFECTS } from "./core/specialEffects";
import type { weaponParams } from "./data/weapon-params";

type Overwrites = Record<
	string,
	Partial<Record<"High" | "Mid" | "Low", number>>
>;

export interface BaseWeaponStats extends RangeParams {
	/** Replacing default values of the ability json for this specific weapon */
	overwrites?: Overwrites;
	/** Weapon's weight class. "Light/Heavy weapon" */
	WeaponSpeedType?: "Slow" | "Fast";
	/** Nozzlenose: frames of pause after each burst of three shots */
	TripleShotSpanFrame?: number;
	/** Frames between shots while holding fire (shooters, blasters, dualies, splatlings) */
	RepeatFrame?: number;
	/** Frames between shots in the secondary mode (Squeezer, Ballpoint Splatling) */
	RepeatFrame_Variable?: number;
	/** Splatling: frames to charge the first ring */
	ChargeFrame_First?: number;
	/** Splatling: frames it keeps firing after charging the first ring */
	MaxShootingFrame_First?: number;
	/** Splatling: frames it keeps firing after a full charge */
	MaxShootingFrame_Second?: number;
	/** Brella shield HP regenerated per frame */
	CanopyCureHPPerFrame?: number;
	/** Launched brella shield's damage per hit */
	CanopyDamage?: number;
	/** Frames between the launched brella shield's hits */
	CanopyDamageIntervalFrame?: number;
	/** Frames without a shield after it's launched or broken */
	CanopyNakedFrame?: number;
	/** Amount of frames charge can be held */
	KeepChargeFullFrame?: number;
	/** Amount of frames full charge takes */
	ChargeFrameFullCharge?: number;
	MoveSpeed?: number;
	MoveSpeed_Charge?: number;
	MoveSpeedFullCharge?: number;
	MoveSpeedVariable?: number;
	DamageParam_ValueMax?: number;
	DamageParam_ValueMin?: number;
	DamageParam_ValueFullChargeMax?: number;
	DamageParam_ValueDirect?: number;
	DamageParam_ValueDirectMax?: number;
	DamageParam_ValueDirectMin?: number;
	/** Dread Wringer */
	DamageParam_Secondary_ValueDirectMax?: number;
	DamageParam_Secondary_ValueDirectMin?: number;
	DamageParam_SplatanaVerticalDirect?: number;
	DamageParam_SplatanaVertical?: number;
	DamageParam_SplatanaHorizontalDirect?: number;
	DamageParam_SplatanaHorizontal?: number;
	DamageLapOverParam_ValueMax?: number;
	DamageLapOverParam_ValueMin?: number;
	Variable_Damage_ValueMax?: number;
	Variable_Damage_ValueMin?: number;
	BodyParam_Damage?: number;
	SwingUnitGroupParam_DamageParam_DamageMinValue?: number;
	SwingUnitGroupParam_DamageParam_DamageMaxValue?: number;
	VerticalSwingUnitGroupParam_DamageParam_DamageMinValue?: number;
	VerticalSwingUnitGroupParam_DamageParam_DamageMaxValue?: number;
	WideSwingUnitGroupParam_DamageParam_DamageMinValue?: number;
	WideSwingUnitGroupParam_DamageParam_DamageMaxValue?: number;
	Jump_DegSwerve?: number;
	Stand_DegSwerve?: number;
	Variable_Jump_DegSwerve?: number;
	Variable_Stand_DegSwerve?: number;
	/** Damage caused by charger's full charged shot */
	DamageParam_ValueFullCharge?: number;
	/** Max damage caused by charger's charged shot before fully charged */
	DamageParam_ValueMaxCharge?: number;
	/** Charger tap shot damage */
	DamageParam_ValueMinCharge?: number;
	BlastParam_SplashDamage?: number;
	BlastParam_DistanceDamage?: Array<DistanceDamage>;
	/** S-BLAST's blast when the shot is fired mid-jump */
	BlastJumpParam_DistanceDamage?: Array<DistanceDamage>;
	/** Brella shield HP */
	CanopyHP?: number;
	/** Amount of frames white ink (=no ink recovery during this time) takes */
	InkRecoverStop?: number;
	InkRecoverStop_WeaponVerticalSwingParam?: number;
	InkRecoverStop_WeaponWideSwingParam?: number;
	/** How much ink one shot consumes? InkConsume = 0.5 means 2 shots per full tank */
	InkConsume?: number;
	/** Squeezer rapid fire (secondary mode) consumption per shot */
	InkConsumeVariable?: number;
	/** How much ink one slosh of slosher consumes? */
	InkConsumeSlosher?: number;
	/** How much ink one fully charged shot consumes? */
	InkConsumeFullCharge?: number;
	/** How much ink one tap shot consumes? */
	InkConsumeMinCharge?: number;
	/** How much ink one full charge of splatling consumes? */
	InkConsumeFullChargeSplatling?: number;
	/** How much ink one swing of brush consumes? */
	InkConsume_WeaponSwingParam?: number;
	/** How much ink one vertical swing of roller consumes? */
	InkConsume_WeaponVerticalSwingParam?: number;
	/** How much ink one horizontal swing of roller consumes? */
	InkConsume_WeaponWideSwingParam?: number;
	/** How much ink one swing of splatana consumes? */
	InkConsume_SwingParam?: number;
	/** How much ink brella shield launch consumes? */
	InkConsumeUmbrella_WeaponShelterCanopyParam?: number;
	/** How much ink one brella shot consumes? */
	InkConsume_WeaponShelterShotgunParam?: number;
	/** How much ink a dualie dodge roll consumes? */
	InkConsume_SideStepParam?: number;
	/** How much ink rolling with a roller or brush consumes per frame at full rolling speed? */
	InkConsumeMaxPerFrame_WeaponRollParam?: number;
	/** How much ink a fully charged Splatana shot consumes? */
	InkConsumeFullCharge_ChargeParam?: number;

	// Range parameters for chargers (direct distance values)
	/** Charger full charge range */
	DistanceFullCharge?: number;
	/** Charger max charge range */
	DistanceMaxCharge?: number;
	/** Charger min charge range */
	DistanceMinCharge?: number;

	/** Which way of shooting the `Range_*` params describe, set when the weapon has `Range_Variants` */
	Range_VariantKey?: RangeVariantKey;
	/** Other ways of shooting the weapon that fly differently (a roller's horizontal swing, a charger's tap shot) */
	Range_Variants?: RangeVariantParams[];
}

/** A way of shooting a main weapon with its own flight, e.g. a roller's vertical or horizontal swing */
export type RangeVariantKey = (typeof RANGE_VARIANT_KEYS)[number];

interface RangeVariantParams extends RangeParams {
	Range_VariantKey: RangeVariantKey;
}

/** How a main weapon's shot flies, see comp-analyzer's `WeaponRange` */
export interface RangeParams {
	/** Initial bullet velocity */
	Range_SpawnSpeed?: number;
	/** Upward angle the bullet is shot at, in degrees (vertical roller swings) */
	Range_SpawnAngle?: number;
	/** How far in front of the player the bullet spawns (Splatanas) */
	Range_SpawnOffsetZ?: number;
	/** Velocity cap after straight phase */
	Range_GoStraightStateEndMaxSpeed?: number;
	/** Frames in straight phase */
	Range_GoStraightToBrakeStateFrame?: number;
	/** Gravity constant (typically 0.016) */
	Range_FreeGravity?: number;
	/** Air resistance during free phase (typically 0.02) */
	Range_FreeAirResist?: number;
	/** Velocity multiplier (typically 2.0) */
	Range_ZRate?: number;
	/** Air resistance during brake phase (typically 0.36) */
	Range_BrakeAirResist?: number;
	/** Gravity during brake phase (typically 0.07) */
	Range_BrakeGravity?: number;
	/** Frames in brake phase (typically 4) */
	Range_BrakeToFreeStateFrame?: number;
	/** Brake phase ends early once the bullet falls faster than this (typically -0.15) */
	Range_BrakeToFreeVelocityY?: number;
	/** Max frames (Splatanas, blasters) or max bounces (Bloblobber) before projectile stops */
	Range_BurstFrame?: number;
	/** Speed multiplier after bouncing (Bloblobber only) */
	Range_BounceAfterMaxSpeed?: number;
	/** Straight line flight distance (a charger's tap shot) */
	Range_Distance?: number;
	/** Damage by distance from the shooter (rollers, brushes) */
	Range_DistanceDamage?: DistanceDamage[];
	/** Blaster explosion radius */
	BlastRadius?: number;
}

export interface WeaponKit {
	subWeaponId: SubWeaponId;
	specialWeaponId: SpecialWeaponId;
	SpecialPoint: number;
}

export type MainWeaponParams = BaseWeaponStats & WeaponKit;

export interface DistanceDamage {
	Damage: number;
	Distance: number;
}

export interface SubWeaponParams {
	overwrites?: Overwrites;
	SubInkSaveLv: 0 | 1 | 2 | 3 | 4;
	/** How much ink one usage of the sub consumes */
	InkConsume: number;
	/** Amount of frames white ink (=no ink recovery during this time) takes */
	InkRecoverStop: number;
	/** Damage dealt at different radiuses */
	DistanceDamage?: Array<DistanceDamage | DistanceDamage[]>;
	/** Damage dealt by explosion at different radiuses (fizzy bomb bounces) */
	DistanceDamage_BlastParamArray?: Array<DistanceDamage | DistanceDamage[]>;
	/** Damage dealt by explosion at different radiuses (torpedo explosion air to ground) */
	DistanceDamage_BlastParamChase?: Array<DistanceDamage>;
	/** Damage dealt by explosion at different radiuses (rolling torpedo) */
	DistanceDamage_SplashBlastParam?: Array<DistanceDamage>;
	/** Damage dealt by direct hit */
	DirectDamage?: number;
	/** HP of the placed sub (e.g. Sprinkler), when it doesn't scale with Sub Power Up */
	ObjectHP?: number;
	/** How far the sub lands from its thrower on flat ground at 0 AP, absent for a sub put down where the player stands */
	Reach_ThrowDistance?: number;
}

type SpecialWeaponParamsObject = (typeof weaponParams)["specialWeapons"];
export type SpecialWeaponParams = SpecialWeaponParamsObject[SpecialWeaponId] & {
	overwrites?: Overwrites;
	// no idea why these is not inferred
	WaveDamage?: number;
	ExhaleBlastParamMaxChargeDistanceDamage?: Array<DistanceDamage>;
	ExhaleBlastParamMinChargeDistanceDamage?: Array<DistanceDamage>;
	InhaleDamage?: number;
	SwingDamage?: Array<DistanceDamage>;
	ThrowDamage?: Array<DistanceDamage>;
	ThrowDirectDamage?: number;
	BulletDamageMin?: number;
	BulletDamageMax?: number;
	SplashDamageMax?: Array<DistanceDamage>;
	SplashDamageMin?: Array<DistanceDamage>;
	CannonDamage?: Array<DistanceDamage>;
	BumpDamage?: number;
	JumpDamage?: number;
	TickDamage?: number;

	// Map planner range circle params (populated by scripts/create-analyzer-json.ts).
	/** Effect radius for area specials (Big Bubbler, Ink Storm, ...) */
	Range_Radius?: number;
	/** Straight-flight range for projectile specials with a fixed distance (Inkjet) */
	Range_Distance?: number;
	/** Outer blast radius drawn around a projectile special's impact */
	Range_BlastRadius?: number;
	/** Projectile trajectory params (Trizooka, Crab Tank); see comp-analyzer weapon-range */
	Range_SpawnSpeed?: number;
	Range_GoStraightStateEndMaxSpeed?: number;
	Range_GoStraightToBrakeStateFrame?: number;
	Range_FreeGravity?: number;
	Range_FreeAirResist?: number;
	Range_BrakeAirResist?: number;
	Range_BrakeGravity?: number;
	Range_BrakeToFreeStateFrame?: number;
	Range_BrakeToFreeVelocityY?: number;

	// Map planner reach params, at 0 AP of Special Power Up (populated by scripts/create-analyzer-json.ts).
	/** Farthest a thrown special lands from the thrower on flat ground */
	Reach_ThrowDistance?: number;
	/** Nearest a thrown special (or Zipcaster's hook) lands from the player */
	Reach_ThrowMinDistance?: number;
	/** How far Reefslider rides before it bursts */
	Reach_TravelDistance?: number;
	/** Area a placed special covers around where it lands (Big Bubbler's bubble, Tacticooler's serving area…) */
	Reach_AreaRadius?: number;
	/** Super Chump's decoys land within an ellipse this far across the throw */
	Reach_SpreadSideRadius?: number;
	/** …and this far along it */
	Reach_SpreadDepthRadius?: number;
	/** Ink Storm's cloud */
	Reach_DriftRadius?: number;
	/** How far Ink Storm's cloud drifts on in the direction it was thrown */
	Reach_DriftDistance?: number;
	/** Splattercolor Screen's wall, to each side */
	Reach_WallHalfWidth?: number;
	/** How far Splattercolor Screen's wall moves on in the direction it was thrown */
	Reach_WallDistance?: number;
	/** Ink Vac's suction */
	Reach_ConeLength?: number;
	Reach_ConeStartRadius?: number;
	Reach_ConeEndRadius?: number;
	/** Zipcaster's blast where its hook lands, at its full size */
	Reach_HookBlastRadius?: number;
	/** …only this much of it after a zip up to Reach_HookBlastShortLength long */
	Reach_HookBlastShortRate?: number;
	Reach_HookBlastShortLength?: number;
	/** …growing to its full size after a zip this long */
	Reach_HookBlastFullLength?: number;
};

export type ParamsJson = {
	baseWeaponStats: Record<MainWeaponId, BaseWeaponStats>;
	weaponKits: Record<MainWeaponId, WeaponKit>;
	subWeapons: Record<SubWeaponId, SubWeaponParams>;
	specialWeapons: SpecialWeaponParamsObject;
};

export interface Stat<T = number> {
	value: T;
	baseValue: T;
	modifiedBy: Ability | Array<Ability>;
}

export type AbilityPoints = Map<AbilityWithUnknown, number>;

export type AbilityChunks = Map<AbilityWithUnknown, number>;

export interface StatFunctionInput {
	weaponSplId: MainWeaponId;
	mainWeaponParams: MainWeaponParams;
	subWeaponParams: SubWeaponParams;
	specialWeaponParams: SpecialWeaponParams;
	abilityPoints: AbilityPoints;
	mainOnlyAbilities: Array<Ability>;
	hasTacticooler: boolean;
}

export type InkConsumeType = (typeof INK_CONSUME_TYPES)[number];

export const INK_CONSUME_TYPES = [
	"NORMAL",
	"SWING",
	"SLOSH",
	"VERTICAL_SWING",
	"HORIZONTAL_SWING",
	"SECONDARY_MODE",
	"TAP_SHOT",
	"FULL_CHARGE",
	"SPLATLING_CHARGE",
	"SHIELD_LAUNCH",
	"DUALIE_ROLL",
] as const;

export interface FullInkTankOption {
	subsUsed: number;
	value: number;
	type: InkConsumeType;
}

export type MainWeaponInkConsumptionStats = {
	[K in InkConsumeType as `mainWeaponInkConsumptionPercentage_${K}`]?: Stat;
};

export type DamageType = (typeof DAMAGE_TYPE)[number];

export type TenacityPlayerDeficit = (typeof TENACITY_PLAYER_DEFICITS)[number];

export interface Damage {
	value: number;
	type: DamageType;
	distance?: number | [number, number];
	shotsToSplat?: number;
	/** Time from the first hit to the splatting one when holding fire, travel time not included */
	secondsToSplat?: number;
	multiShots?: number;
}

export interface SubWeaponDamage extends Damage {
	baseValue: number;
	subWeaponId: SubWeaponId;
}

export interface AnalyzedBuild {
	weapon: {
		subWeaponSplId: SubWeaponId;
		specialWeaponSplId: SpecialWeaponId;
		brellaCanopyHp?: number;
		maxChargeHoldSeconds?: number;
		fullChargeSeconds?: number;
		speedType: NonNullable<MainWeaponParams["WeaponSpeedType"]> | "Normal";
		multiShots?: number;
		shotsPerSecond?: number;
		shotsPerSecondSecondaryMode?: number;
		/** Splatling */
		firstRingChargeSeconds?: number;
		firstRingFiringSeconds?: number;
		fullChargeFiringSeconds?: number;
		brellaCanopyRegenHpPerSecond?: number;
		brellaCanopyLaunchedDamage?: number;
		brellaCanopyLaunchedHitIntervalSeconds?: number;
		/** Time without a shield after it's launched or broken */
		brellaCanopyReturnSeconds?: number;
	};
	stats: {
		specialPoint: Stat;
		specialLost: Stat;
		specialLostSplattedByRP: Stat;
		/** Seconds for Tenacity to fill the special gauge, keyed by how many players the team is down. */
		tenacitySecondsToSpecial?: Record<TenacityPlayerDeficit, number>;
		mainWeaponWhiteInkSeconds?: number;
		mainWeaponWhiteInkSecondsHorizontalSwing?: number;
		mainWeaponWhiteInkSecondsVerticalSwing?: number;
		subWeaponWhiteInkSeconds: number;
		subWeaponInkConsumptionPercentage: Stat;
		/** Seconds a full ink tank lasts rolling at full speed (rollers and brushes) */
		mainWeaponRollSeconds?: Stat;
		fullInkTankOptions: Array<FullInkTankOption & { id: string }>;
		damages: Array<Damage & { id: string }>;
		specialWeaponDamages: Array<Damage & { id: string }>;
		subWeaponDefenseDamages: Array<SubWeaponDamage & { id: string }>;
		squidFormInkRecoverySeconds: Stat;
		humanoidFormInkRecoverySeconds: Stat;
		runSpeed: Stat;
		runSpeedHoldingRainmaker: Stat;
		shootingRunSpeed?: Stat;
		shootingRunSpeedCharging?: Stat;
		shootingRunSpeedFullCharge?: Stat;
		shootingRunSpeedSecondaryMode?: Stat;
		swimSpeed: Stat;
		swimSpeedHoldingRainmaker: Stat;
		runSpeedInEnemyInk: Stat;
		jumpHeightInEnemyInk: Stat;
		framesBeforeTakingDamageInEnemyInk: Stat;
		damageTakenInEnemyInkPerSecond: Stat;
		enemyInkDamageLimit: Stat;
		quickRespawnTime: Stat;
		quickRespawnTimeSplattedByRP: Stat;
		superJumpTimeGroundFrames: Stat;
		superJumpTimeTotal: Stat;
		shotSpreadAir?: Stat | number;
		shotSpreadGround?: number;
		shotAutofireSpreadAir?: Stat | number;
		shotAutofireSpreadGround?: number;
		squidSurgeChargeFrames: Stat;
		squidRollSpeedRetained: Stat;

		subDefPointSensorMarkedTimeInSeconds: Stat;
		subDefInkMineMarkedTimeInSeconds: Stat;
		subDefAngleShooterMarkedTimeInSeconds: Stat;
		subDefToxicMistMovementReduction: Stat;

		subVelocity?: Stat;
		subFirstPhaseDuration?: Stat;
		subSecondPhaseDuration?: Stat;
		subMarkingTimeInSeconds?: Stat;
		subMarkingRadius?: Stat;
		subExplosionRadius?: Stat;
		subHp?: Stat;
		subQsjBoost?: Stat;

		specialDurationInSeconds?: Stat;
		specialDamageDistance?: Stat;
		specialPaintRadius?: Stat;
		specialFieldHp?: Stat;
		specialDeviceHp?: Stat;
		specialHookInkConsumptionPercentage?: Stat;
		specialInkConsumptionPerSecondPercentage?: Stat;
		specialReticleRadius?: Stat;
		specialThrowDistance?: Stat;
		specialMoveSpeed?: Stat;
		specialAutoChargeRate?: Stat;
		specialMaxRadius?: Stat;
		specialRadiusRangeMin?: Stat;
		specialRadiusRangeMax?: Stat;
		specialPowerUpDuration?: Stat;
	} & MainWeaponInkConsumptionStats;
}

export type SpecialEffectType = (typeof SPECIAL_EFFECTS)[number]["type"];

export type AnyWeapon =
	| { type: "MAIN"; id: MainWeaponId }
	| { type: "SUB"; id: SubWeaponId }
	| { type: "SPECIAL"; id: SpecialWeaponId };

import * as R from "remeda";
import { describe, expect, test } from "vitest";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import { damageTypeToWeaponType } from "../analyzer-constants";
import { buildStats } from "./stats";
import { mainWeaponParams } from "./utils";

describe("Analyze build", () => {
	test("Every main weapon has damage", () => {
		const weaponsWithoutDamage: MainWeaponId[] = [];

		for (const weaponSplId of mainWeaponIds) {
			const analyzed = buildStats({
				weaponSplId,
				hasTacticooler: false,
			});

			const hasDamage = analyzed.stats.damages.some(
				(dmg) => damageTypeToWeaponType[dmg.type] === "MAIN",
			);

			if (!hasDamage) {
				weaponsWithoutDamage.push(weaponSplId);
			}
		}

		expect(
			weaponsWithoutDamage.length,
			`Weapons without damage set: ${weaponsWithoutDamage.join(", ")}`,
		).toBe(0);
	});

	test("Special Power Up increases special damage distances", () => {
		const REEFSLIDER_WEAPON_ID = 30;
		const distances = (abilityPoints: Map<"SPU", number>) =>
			buildStats({
				weaponSplId: REEFSLIDER_WEAPON_ID,
				abilityPoints,
				hasTacticooler: false,
			}).stats.specialWeaponDamages.map((damage) => ({
				value: damage.value,
				distance: damage.distance,
			}));

		expect(distances(new Map())).toEqual([
			{ value: 220, distance: 9 },
			{ value: 70, distance: 12.7 },
			{ value: 220, distance: undefined },
		]);
		expect(distances(new Map([["SPU", 57]]))).toEqual([
			{ value: 220, distance: 10.8 },
			{ value: 70, distance: 15.24 },
			{ value: 220, distance: undefined },
		]);
	});

	test("ink recovery delay falls back to the game default", () => {
		const SPLATTERSHOT_ID = 40;
		const analyzed = buildStats({
			weaponSplId: SPLATTERSHOT_ID,
			hasTacticooler: false,
		});

		expect(analyzed.stats.mainWeaponWhiteInkSeconds).toBe(0.333);
	});

	test("Burst Bomb direct hit combines contact damage and the closest blast", () => {
		const BURST_BOMB_ID = 2;
		const directHits = buildStats({
			weaponSplId: 0,
			hasTacticooler: false,
		}).stats.subWeaponDefenseDamages.filter(
			(damage) =>
				damage.subWeaponId === BURST_BOMB_ID && damage.type === "BOMB_DIRECT",
		);

		expect(directHits.map((damage) => damage.baseValue)).toEqual([60]);
	});

	test("Ninja Squid decreases swim speed", () => {
		const analyzed = buildStats({
			weaponSplId: 0,
			hasTacticooler: false,
		});

		const analyzedWithNS = buildStats({
			weaponSplId: 0,
			mainOnlyAbilities: ["NS"],
			hasTacticooler: false,
		});

		expect(analyzed.stats.swimSpeed.value).toBeGreaterThan(
			analyzedWithNS.stats.swimSpeed.value,
		);
	});

	test.each([
		{ why: "heavyweight swims like a middleweight", weaponSplId: 4020 },
		{ why: "middleweight", weaponSplId: 40 },
	] as const)(
		"swim speed holding the Rainmaker uses the middleweight speed at most ($why)",
		({ weaponSplId }) => {
			const analyzed = buildStats({
				weaponSplId,
				mainOnlyAbilities: ["NS"],
				hasTacticooler: false,
			});

			expect(analyzed.stats.swimSpeedHoldingRainmaker.value).toBe(1.536);
		},
	);

	test("lightweight keeps its speed holding the Rainmaker", () => {
		const SPLOOSH_O_MATIC_ID = 0;
		const analyzed = buildStats({
			weaponSplId: SPLOOSH_O_MATIC_ID,
			hasTacticooler: false,
		});

		expect(analyzed.stats.swimSpeedHoldingRainmaker.value).toBe(1.613);
		expect(analyzed.stats.runSpeedHoldingRainmaker.value).toBe(0.832);
	});

	test("heavyweight runs like a middleweight holding the Rainmaker", () => {
		const HYDRA_SPLATLING_ID = 4020;
		const analyzed = buildStats({
			weaponSplId: HYDRA_SPLATLING_ID,
			hasTacticooler: false,
		});

		expect(analyzed.stats.runSpeedHoldingRainmaker.value).toBe(0.768);
	});

	test("being splatted by Respawn Punisher cuts Special Saver AP unless Tacticooler is active", () => {
		const specialLostSplattedByRP = (hasTacticooler: boolean) =>
			buildStats({
				weaponSplId: 40,
				abilityPoints: new Map([["SS", 20]]),
				hasTacticooler,
			}).stats.specialLostSplattedByRP.value;

		expect(specialLostSplattedByRP(false)).toBe(39.12);
		expect(specialLostSplattedByRP(true)).toBe(32.73);
	});

	test.each([
		{ why: "Splattershot", weaponSplId: 40, shotsPerSecond: 10, seconds: 0.2 },
		{
			why: "L-3 Nozzlenose bursts",
			weaponSplId: 300,
			shotsPerSecond: 11.25,
			seconds: 0.267,
		},
		{
			why: "Rapid Blaster",
			weaponSplId: 240,
			shotsPerSecond: 1.71,
			seconds: 0.583,
		},
		{
			why: "Heavy Splatling",
			weaponSplId: 4010,
			shotsPerSecond: 15,
			seconds: 0.2,
		},
	] as const)(
		"fire rate and time to splat ($why)",
		({ weaponSplId, shotsPerSecond, seconds }) => {
			const analyzed = buildStats({ weaponSplId, hasTacticooler: false });
			const maxDamage = analyzed.stats.damages.find(
				(damage) => damage.shotsToSplat,
			);

			expect(analyzed.weapon.shotsPerSecond).toBe(shotsPerSecond);
			expect(maxDamage?.secondsToSplat).toBe(seconds);
		},
	);

	test("Snipewriter's full charge ink is split over its five shots", () => {
		const SNIPEWRITER_ID = 2070;
		const analyzed = buildStats({
			weaponSplId: SNIPEWRITER_ID,
			hasTacticooler: false,
		});

		expect(
			analyzed.stats.mainWeaponInkConsumptionPercentage_FULL_CHARGE?.baseValue,
		).toBe(7.5);
	});

	test("Stringer ink recovery delay falls back to the game default", () => {
		const TRI_STRINGER_ID = 7010;
		const analyzed = buildStats({
			weaponSplId: TRI_STRINGER_ID,
			hasTacticooler: false,
		});

		expect(analyzed.stats.mainWeaponWhiteInkSeconds).toBe(0.333);
	});

	test("splatling charge and firing times", () => {
		const HEAVY_SPLATLING_ID = 4010;
		const { weapon } = buildStats({
			weaponSplId: HEAVY_SPLATLING_ID,
			hasTacticooler: false,
		});

		expect(weapon.firstRingChargeSeconds).toBe(0.8);
		expect(weapon.fullChargeSeconds).toBe(1.2);
		expect(weapon.firstRingFiringSeconds).toBe(1.333);
		expect(weapon.fullChargeFiringSeconds).toBe(2.667);
	});

	test("brella canopy stats", () => {
		const SPLAT_BRELLA_ID = 6000;
		const UNDERCOVER_BRELLA_ID = 6020;
		const splatBrella = buildStats({
			weaponSplId: SPLAT_BRELLA_ID,
			hasTacticooler: false,
		}).weapon;
		const undercoverBrella = buildStats({
			weaponSplId: UNDERCOVER_BRELLA_ID,
			hasTacticooler: false,
		}).weapon;

		expect(splatBrella.brellaCanopyRegenHpPerSecond).toBe(150);
		expect(splatBrella.brellaCanopyLaunchedDamage).toBe(30);
		expect(splatBrella.brellaCanopyReturnSeconds).toBe(5.5);
		expect(undercoverBrella.brellaCanopyLaunchedDamage).toBeUndefined();
	});

	test("tracking time at max Sub Resistance Up isn't cut short by rounding", () => {
		const analyzed = buildStats({
			weaponSplId: 40,
			abilityPoints: new Map([["SRU", 57]]),
			hasTacticooler: false,
		});

		expect(analyzed.stats.subDefPointSensorMarkedTimeInSeconds.value).toBe(0.8);
	});

	test("super jump frames are truncated", () => {
		const analyzed = buildStats({
			weaponSplId: 40,
			abilityPoints: new Map([["QSJ", 10]]),
			hasTacticooler: false,
		});

		expect(analyzed.stats.superJumpTimeGroundFrames.value).toBe(43);
		expect(analyzed.stats.superJumpTimeTotal.value).toBe(2.983);
	});

	test("Tacticooler / RP calculated correctly", () => {
		const fullQR = buildStats({
			weaponSplId: 0,
			abilityPoints: new Map([["QR", 57]]),
			hasTacticooler: false,
		});

		const tacticooler = buildStats({
			weaponSplId: 0,
			abilityPoints: new Map([["QR", 57]]),
			hasTacticooler: true,
		});

		expect(
			fullQR.stats.quickRespawnTime.value,
			"Base QR should be same whether 57AP of QR or Tacticooler",
		).toBe(tacticooler.stats.quickRespawnTime.value);
		expect(
			fullQR.stats.quickRespawnTimeSplattedByRP.value,
			"Tacticooler splatted by RP should respawn faster than 57AP of QR",
		).toBeGreaterThan(tacticooler.stats.quickRespawnTimeSplattedByRP.value);
		expect(
			tacticooler.stats.quickRespawnTime.value,
			"Tacticooler should respawn faster than Tacticooler splatted by RP",
		).toBeLessThan(tacticooler.stats.quickRespawnTimeSplattedByRP.value);
	});

	test("Accounts for Jr. big ink tank with sub weapon ink consumption %", () => {
		const analyzedDualieSquelchers = buildStats({
			weaponSplId: 5030,
			hasTacticooler: false,
		});

		const analyzedJr = buildStats({
			weaponSplId: 10,
			hasTacticooler: false,
		});

		expect(
			analyzedDualieSquelchers.stats.subWeaponInkConsumptionPercentage.value,
		).toBeGreaterThan(analyzedJr.stats.subWeaponInkConsumptionPercentage.value);
	});

	test("Tenacity special charge time is only calculated with Tenacity in the build", () => {
		const analyzed = buildStats({
			weaponSplId: 0,
			hasTacticooler: false,
		});

		const analyzedWithTenacity = buildStats({
			weaponSplId: 0,
			mainOnlyAbilities: ["T"],
			hasTacticooler: false,
		});

		expect(analyzed.stats.tenacitySecondsToSpecial).toBeUndefined();
		expect(analyzedWithTenacity.stats.tenacitySecondsToSpecial).toBeDefined();
	});

	test("Tenacity special charge time is not affected by Special Charge Up", () => {
		const analyzed = buildStats({
			weaponSplId: 0,
			mainOnlyAbilities: ["T"],
			hasTacticooler: false,
		});

		const analyzedWithSCU = buildStats({
			weaponSplId: 0,
			abilityPoints: new Map([["SCU", 57]]),
			mainOnlyAbilities: ["T"],
			hasTacticooler: false,
		});

		expect(
			analyzedWithSCU.stats.specialPoint.value,
			"Special Charge Up should lower the points needed for special",
		).toBeLessThan(analyzed.stats.specialPoint.value);
		expect(analyzedWithSCU.stats.tenacitySecondsToSpecial).toEqual(
			analyzed.stats.tenacitySecondsToSpecial,
		);
	});

	test("Tenacity fills the special gauge faster the more players the team is down", () => {
		const analyzed = buildStats({
			weaponSplId: 0,
			mainOnlyAbilities: ["T"],
			hasTacticooler: false,
		});

		const secondsToSpecial = analyzed.stats.tenacitySecondsToSpecial!;

		expect(secondsToSpecial[2]).toBeLessThan(secondsToSpecial[1]);
		expect(secondsToSpecial[3]).toBeLessThan(secondsToSpecial[2]);
	});

	const subPowerApToQuickSuperJumpAp = new Map([
		[0, 0],
		[3, 3],
		[6, 7],
		[13, 18],
		[28, 38],
		[57, 57],
	]);

	test("Main weapon ink consumption % exists per ink consume type of the weapon", () => {
		const analyzedCharger = buildStats({
			weaponSplId: 2010,
			hasTacticooler: false,
		});

		expect(
			analyzedCharger.stats.mainWeaponInkConsumptionPercentage_TAP_SHOT,
		).toBeDefined();
		expect(
			analyzedCharger.stats.mainWeaponInkConsumptionPercentage_FULL_CHARGE,
		).toBeDefined();
		expect(
			analyzedCharger.stats.mainWeaponInkConsumptionPercentage_NORMAL,
		).toBeUndefined();
	});

	test.each([
		{ why: "Tri-Stringer", weaponSplId: 7010 },
		{ why: "REEF-LUX 450", weaponSplId: 7020 },
		{ why: "Wellstring V", weaponSplId: 7030 },
	] as const)(
		"Stringer has tap shot ink consumption ($why)",
		({ weaponSplId }) => {
			const analyzed = buildStats({ weaponSplId, hasTacticooler: false });

			expect(
				analyzed.stats.mainWeaponInkConsumptionPercentage_TAP_SHOT,
			).toBeDefined();
		},
	);

	test.each([
		{ why: "Painbrush", weaponSplId: 1120, expected: 0.833 },
		{ why: "Splatana Stamper", weaponSplId: 8000, expected: 0.667 },
		{ why: "Tenta Brella", weaponSplId: 6010, expected: 1.167 },
	] as const)(
		"Main weapon no ink recovery time comes from the weapon's action params ($why)",
		({ weaponSplId, expected }) => {
			const analyzed = buildStats({ weaponSplId, hasTacticooler: false });

			expect(analyzed.stats.mainWeaponWhiteInkSeconds).toBe(expected);
		},
	);

	test("S-BLAST '92 jumping blast has its own radius", () => {
		const analyzed = buildStats({ weaponSplId: 260, hasTacticooler: false });

		const jumpDamages = analyzed.stats.damages.filter(
			(damage) => damage.type === "DISTANCE_JUMP",
		);

		expect(jumpDamages.map((damage) => damage.distance)).toEqual([
			0.975, 3.635,
		]);
	});

	test("Roller no ink recovery time is split by swing direction", () => {
		const analyzed = buildStats({ weaponSplId: 1010, hasTacticooler: false });

		expect(analyzed.stats.mainWeaponWhiteInkSeconds).toBeUndefined();
		expect(analyzed.stats.mainWeaponWhiteInkSecondsHorizontalSwing).toBe(0.717);
		expect(analyzed.stats.mainWeaponWhiteInkSecondsVerticalSwing).toBe(0.967);
	});

	test("Squeezer rapid fire has its own ink consumption and run speed", () => {
		const analyzed = buildStats({
			weaponSplId: 400,
			hasTacticooler: false,
		});

		expect(
			analyzed.stats.mainWeaponInkConsumptionPercentage_SECONDARY_MODE!
				.baseValue,
		).toBeLessThan(
			analyzed.stats.mainWeaponInkConsumptionPercentage_NORMAL!.baseValue,
		);
		expect(analyzed.stats.shootingRunSpeedSecondaryMode!.baseValue).toBe(0.72);
	});

	test("ISM decreases main weapon ink consumption %", () => {
		const analyzed = buildStats({
			weaponSplId: 0,
			hasTacticooler: false,
		});

		const analyzedWithISM = buildStats({
			weaponSplId: 0,
			abilityPoints: new Map([["ISM", 20]]),
			hasTacticooler: false,
		});

		const stat = analyzed.stats.mainWeaponInkConsumptionPercentage_NORMAL!;
		const statWithISM =
			analyzedWithISM.stats.mainWeaponInkConsumptionPercentage_NORMAL!;

		expect(stat.value).toBe(stat.baseValue);
		expect(statWithISM.baseValue).toBe(stat.baseValue);
		expect(statWithISM.value).toBeLessThan(statWithISM.baseValue);
	});

	test("Rolling time on a full tank only exists for rollers and brushes", () => {
		const splatRoller = buildStats({
			weaponSplId: 1010,
			hasTacticooler: false,
		});
		const inkbrush = buildStats({ weaponSplId: 1100, hasTacticooler: false });
		const splattershot = buildStats({ weaponSplId: 40, hasTacticooler: false });

		expect(splatRoller.stats.mainWeaponRollSeconds?.baseValue).toBe(16.667);
		expect(inkbrush.stats.mainWeaponRollSeconds?.baseValue).toBe(13.333);
		expect(splattershot.stats.mainWeaponRollSeconds).toBeUndefined();
	});

	test("ISM increases rolling time on a full tank", () => {
		const analyzed = buildStats({ weaponSplId: 1100, hasTacticooler: false });
		const analyzedWithISM = buildStats({
			weaponSplId: 1100,
			abilityPoints: new Map([["ISM", 20]]),
			hasTacticooler: false,
		});

		const stat = analyzed.stats.mainWeaponRollSeconds!;
		const statWithISM = analyzedWithISM.stats.mainWeaponRollSeconds!;

		expect(statWithISM.baseValue).toBe(stat.baseValue);
		expect(statWithISM.value).toBeGreaterThan(statWithISM.baseValue);
	});

	test("RES increases jump height in enemy ink", () => {
		const analyzed = buildStats({
			weaponSplId: 40,
			abilityPoints: new Map([["RES", 57]]),
			hasTacticooler: false,
		});

		expect(analyzed.stats.jumpHeightInEnemyInk.baseValue).toBe(0.8);
		expect(analyzed.stats.jumpHeightInEnemyInk.value).toBe(1.1);
	});

	test("IA removes the speed loss of consecutive Squid Rolls", () => {
		const analyzed = buildStats({
			weaponSplId: 40,
			abilityPoints: new Map([["IA", 57]]),
			hasTacticooler: false,
		});

		expect(analyzed.stats.squidRollSpeedRetained.baseValue).toBe(85);
		expect(analyzed.stats.squidRollSpeedRetained.value).toBe(100);
	});

	test("IA reduces the extra shot spread of jumping", () => {
		const L3_NOZZLENOSE_ID = 300;

		const analyzed = buildStats({
			weaponSplId: L3_NOZZLENOSE_ID,
			abilityPoints: new Map([["IA", 57]]),
			hasTacticooler: false,
		});

		expect(analyzed.stats.shotSpreadAir).toMatchObject({ baseValue: 6 });
		expect(
			(analyzed.stats.shotSpreadAir as { value: number }).value,
		).toBeLessThan(6);
	});

	test("Jumping shot spread is a static value when jumping adds no spread", () => {
		const H3_NOZZLENOSE_ID = 310;

		const analyzed = buildStats({
			weaponSplId: H3_NOZZLENOSE_ID,
			abilityPoints: new Map([["IA", 57]]),
			hasTacticooler: false,
		});

		expect(analyzed.stats.shotSpreadAir).toBe(1);
	});

	test("Accounts for Jr. big ink tank with main weapon ink consumption %", () => {
		const analyzedJr = buildStats({
			weaponSplId: 10,
			hasTacticooler: false,
		});

		const jrParams = mainWeaponParams(10);

		expect(
			analyzedJr.stats.mainWeaponInkConsumptionPercentage_NORMAL?.baseValue,
		).toBe(R.round((jrParams.InkConsume! * 100) / 1.1, 2));
	});

	test.each([
		{ why: "Sploosh 64.709", weaponSplId: 0, iss: 30, ism: 3, expected: 64.7 },
		{
			why: "Sploosh 78.569",
			weaponSplId: 0,
			iss: 31,
			ism: 16,
			expected: 78.56,
		},
		{
			why: "Jr. just under 100",
			weaponSplId: 10,
			iss: 3,
			ism: 1,
			expected: 99.99,
		},
	] as const)(
		"Full ink tank actions are truncated, not rounded up ($why)",
		({ weaponSplId, iss, ism, expected }) => {
			const analyzed = buildStats({
				weaponSplId,
				abilityPoints: new Map([
					["ISS", iss],
					["ISM", ism],
				]),
				hasTacticooler: false,
			});

			const oneSubOption = analyzed.stats.fullInkTankOptions.find(
				(option) => option.subsUsed === 1,
			);

			expect(oneSubOption?.value).toBe(expected);
		},
	);

	test("Sub Power Up Beakon AP boost follows the ability curve, truncated", () => {
		for (const [subPowerAp, quickSuperJumpAp] of subPowerApToQuickSuperJumpAp) {
			const analyzed = buildStats({
				weaponSplId: 1011,
				abilityPoints: new Map([["BRU" as const, subPowerAp]]),
				hasTacticooler: false,
			});

			expect(
				analyzed.stats.subQsjBoost?.value,
				`Wrong AP boost for ${subPowerAp}AP of Sub Power Up: ${
					analyzed.stats.subQsjBoost!.value
				} (expected ${quickSuperJumpAp}))`,
			).toBe(quickSuperJumpAp);
		}
	});
});

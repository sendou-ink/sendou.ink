import { describe, expect, test } from "vitest";
import type {
	AbilityPoints,
	AnalyzedBuild,
} from "~/features/build-analyzer/analyzer-types";
import { buildStats } from "~/features/build-analyzer/core/stats";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	exampleMainWeaponIdWithSpecialWeaponId,
	mainWeaponIds,
	specialWeaponIds,
} from "~/modules/in-game-lists/weapon-ids";
import type { CalculatorDamageType, DamageReceiver } from "../calculator-types";
import { calculateDamage, resolveAllUniqueDamageTypes } from "./objectDamage";

function calculate({
	mainWeaponId = 10,
	subWeaponId,
	specialWeaponId,
	abilityPoints = new Map(),
	damageType = "NORMAL_MAX",
	preAnalyzed,
}: {
	mainWeaponId?: MainWeaponId;
	subWeaponId?: SubWeaponId;
	specialWeaponId?: SpecialWeaponId;
	abilityPoints?: AbilityPoints;
	damageType?: CalculatorDamageType;
	preAnalyzed?: AnalyzedBuild;
}) {
	const analyzed =
		preAnalyzed ??
		buildStats({
			weaponSplId: mainWeaponId,
			hasTacticooler: false,
		});

	return calculateDamage({
		abilityPoints,
		analyzed,
		anyWeapon:
			typeof subWeaponId === "number"
				? { type: "SUB", id: subWeaponId }
				: typeof specialWeaponId === "number"
					? { type: "SPECIAL", id: specialWeaponId }
					: { type: "MAIN", id: mainWeaponId },
		damageType,
		isMultiShot: true,
	});
}

describe("calculateDamage()", () => {
	// the function throws if a weapon resolves to more than one set of damage rates
	test("Every weapon can calculate damage", () => {
		for (const mainWeaponId of mainWeaponIds) {
			const analyzed = buildStats({
				weaponSplId: mainWeaponId,
				hasTacticooler: false,
			});

			for (const damageType of resolveAllUniqueDamageTypes({
				analyzed,
				anyWeapon: { type: "MAIN", id: mainWeaponId },
			})) {
				calculate({ mainWeaponId, damageType });
			}
		}

		const analyzed = buildStats({
			weaponSplId: 0,
			hasTacticooler: false,
		});

		for (const damage of analyzed.stats.subWeaponDefenseDamages) {
			calculate({
				subWeaponId: damage.subWeaponId,
				damageType: damage.type,
				preAnalyzed: analyzed,
			});
		}

		for (const specialWeaponId of specialWeaponIds) {
			const analyzedWithSpecialWeapon = buildStats({
				weaponSplId: exampleMainWeaponIdWithSpecialWeaponId(specialWeaponId),
				hasTacticooler: false,
			});

			for (const damage of analyzedWithSpecialWeapon.stats
				.specialWeaponDamages) {
				if (damage.type === "COMBO") continue;
				calculate({
					specialWeaponId,
					damageType: damage.type,
					preAnalyzed: analyzedWithSpecialWeapon,
				});
			}
		}
	});

	test("BRU increases Splash Wall hitpoints", () => {
		const withoutBRU = calculate({});
		const withBRU = calculate({
			abilityPoints: new Map([["BRU", 10]]),
		});

		const hpWithoutBRU = withoutBRU.find(
			(d) => d.receiver === "Wsb_Shield",
		)?.hitPoints;
		// biome-ignore lint/suspicious/noNonNullAssertedOptionalChain: Biome 2.3.1 upgrade
		const hpWithBRU = withBRU.find((d) => d.receiver === "Wsb_Shield")
			?.hitPoints!;

		expect(typeof hpWithoutBRU).toBe("number");
		expect(typeof hpWithBRU).toBe("number");
		expect(hpWithoutBRU).toBeLessThan(hpWithBRU);
	});

	test("SPU increases Big Bubbler hitpoints", () => {
		const withoutSPU = calculate({});
		const withSPU = calculate({
			abilityPoints: new Map([["SPU", 10]]),
		});

		const hpWithoutSPU = withoutSPU.find(
			(d) => d.receiver === "GreatBarrier_Barrier",
		)?.hitPoints;
		// biome-ignore lint/suspicious/noNonNullAssertedOptionalChain: Biome 2.3.1 upgrade
		const hpWithSPU = withSPU.find((d) => d.receiver === "GreatBarrier_Barrier")
			?.hitPoints!;

		expect(typeof hpWithoutSPU).toBe("number");
		expect(typeof hpWithSPU).toBe("number");
		expect(hpWithoutSPU).toBeLessThan(hpWithSPU);
	});

	const shotsToPopRM: Array<
		[
			weaponId: MainWeaponId,
			damageType: CalculatorDamageType,
			shotsToPop: number,
			shotsToPopOS: number,
		]
	> = [
		// Splattershot
		[40, "NORMAL_MAX", 28, 26],
		// Range Blaster
		[220, "DIRECT", 5, 4],
		// .96 Gal
		[80, "NORMAL_MAX", 17, 15],
		// Luna Blaster
		[200, "DIRECT", 4, 4],
		// Splat Charger
		[2010, "FULL_CHARGE", 4, 3],
		// E-liter 4K
		[2030, "TAP_SHOT", 13, 12],
		// Hydra Splatling
		[4020, "NORMAL_MAX", 32, 29],
		// Sloshing Machine
		[3020, "DIRECT_MAX", 6, 5],
		// Splat Dualies
		[5010, "NORMAL_MAX", 34, 31],
		// Tenta Brella
		[6010, "NORMAL_MAX", 4, 4],
		// Tri-Stringer
		[7010, "COMBINED", 3, 3],
		// REEF-LUX
		[7020, "NORMAL_MIN", 8, 7],
		// Splatana Wiper
		[8010, "SPLATANA_HORIZONTAL", 11, 10],
		// Splatana Wiper
		[8010, "SPLATANA_HORIZONTAL_DIRECT", 9, 8],
		// Splatana Stamper
		[8000, "SPLATANA_VERTICAL_DIRECT", 3, 3],
	];

	test("Calculates matching HTD Rainmaker shield to in-game tests", () => {
		for (const [
			mainWeaponId,
			damageType,
			shotsToPop,
			shotsToPopOS,
		] of shotsToPopRM) {
			const damages = calculate({ mainWeaponId, damageType });

			const damageVsRM = damages.find(
				(d) => d.receiver === "Gachihoko_Barrier",
			)!;

			expect(
				damageVsRM.damages.find((d) => !d.objectShredder)!.hitsToDestroy,
				`Shots to pop wrong for weapon id: ${mainWeaponId}`,
			).toBe(shotsToPop);
			expect(
				damageVsRM.damages.find((d) => d.objectShredder)!.hitsToDestroy,
				`Shots to pop wrong with OS for weapon id: ${mainWeaponId}`,
			).toBe(shotsToPopOS);
		}
	});

	const HYDRA_SPLATLING_ID = 4020;
	test("Hits to destroy Minimum < Maximum < Maximum (Fully charged)", () => {
		const min = calculate({
			mainWeaponId: HYDRA_SPLATLING_ID,
			damageType: "NORMAL_MIN",
		})[0]?.damages[0]?.hitsToDestroy;
		const max = calculate({
			mainWeaponId: HYDRA_SPLATLING_ID,
			damageType: "NORMAL_MAX",
		})[0]?.damages[0]?.hitsToDestroy;
		const maxFullyCharged = calculate({
			mainWeaponId: HYDRA_SPLATLING_ID,
			damageType: "NORMAL_MAX_FULL_CHARGE",
		})[0]?.damages[0]?.hitsToDestroy;

		expect(typeof min).toBe("number");
		expect(typeof max).toBe("number");
		expect(typeof maxFullyCharged).toBe("number");

		expect(min).toBeGreaterThan(max);
		expect(max).toBeGreaterThan(maxFullyCharged);
	});

	const L3_NOZZLENOSE_ID = 300;
	test("Hits to destroy is based on the unrounded damage", () => {
		const damageVsRM = calculateDamage({
			abilityPoints: new Map(),
			analyzed: buildStats({
				weaponSplId: L3_NOZZLENOSE_ID,
				hasTacticooler: false,
			}),
			anyWeapon: { type: "MAIN", id: L3_NOZZLENOSE_ID },
			damageType: "NORMAL_MIN",
			isMultiShot: false,
		})
			.find((d) => d.receiver === "Gachihoko_Barrier")!
			.damages.find((d) => d.objectShredder)!;

		// 19.6075 per hit: 51 hits deal 999.98 to the 1000hp shield
		expect(damageVsRM.value).toBe(19.61);
		expect(damageVsRM.hitsToDestroy).toBe(52);
	});

	const REEFSLIDER_ID = 13;
	test("Reefslider bump destroys a brella canopy in one hit but can't damage the Rainmaker shield", () => {
		const damages = calculate({
			specialWeaponId: REEFSLIDER_ID,
			damageType: "SPECIAL_BUMP",
			preAnalyzed: buildStats({
				weaponSplId: exampleMainWeaponIdWithSpecialWeaponId(REEFSLIDER_ID),
				hasTacticooler: false,
			}),
		});
		const hitsToDestroy = (receiver: string) =>
			damages
				.find((d) => d.receiver === receiver)!
				.damages.find((d) => !d.objectShredder)!.hitsToDestroy;

		expect(hitsToDestroy("BulletUmbrellaCanopyWide")).toBe(1);
		expect(hitsToDestroy("Gachihoko_Barrier")).toBe(Number.POSITIVE_INFINITY);
	});
});

const EXPLOSHER_ID = 3040;
const TRI_STRINGER_ID = 7010;

describe("calculateDamage() direct hit and explosion", () => {
	const damageTo = ({
		mainWeaponId,
		damageType,
		receiver,
	}: {
		mainWeaponId: MainWeaponId;
		damageType: CalculatorDamageType;
		receiver: DamageReceiver;
	}) => {
		const { value, multipliers } = calculate({ mainWeaponId, damageType })
			.find((d) => d.receiver === receiver)!
			.damages.find((d) => !d.objectShredder)!;

		return { value, multipliers };
	};

	test.each([
		{
			why: "direct alone vs Big Bubbler shield",
			damageType: "DIRECT",
			receiver: "GreatBarrier_Barrier",
			expected: { value: 176, multipliers: [3.2] },
		},
		{
			why: "direct with the explosion vs Big Bubbler shield",
			damageType: "COMBINED",
			receiver: "GreatBarrier_Barrier",
			expected: { value: 302, multipliers: [3.2, 3.6] },
		},
		{
			why: "direct alone vs Big Bubbler weak point",
			damageType: "DIRECT",
			receiver: "GreatBarrier_WeakPoint",
			expected: { value: 44, multipliers: [0.8] },
		},
		{
			why: "direct with the explosion vs Big Bubbler weak point",
			damageType: "COMBINED",
			receiver: "GreatBarrier_WeakPoint",
			expected: { value: 75.5, multipliers: [0.8, 0.9] },
		},
	] as const)("Explosher $why", ({ damageType, receiver, expected }) => {
		expect(
			damageTo({ mainWeaponId: EXPLOSHER_ID, damageType, receiver }),
		).toEqual(expected);
	});

	test("Tri-Stringer combined damage vs Booyah Bomb armor counts only the arrows", () => {
		expect(
			damageTo({
				mainWeaponId: TRI_STRINGER_ID,
				damageType: "COMBINED",
				receiver: "NiceBall_Armor",
			}).value,
		).toBe(
			damageTo({
				mainWeaponId: TRI_STRINGER_ID,
				damageType: "NORMAL_MAX",
				receiver: "NiceBall_Armor",
			}).value,
		);
	});
});

const SQUEEZER_ID = 400;
const BALLPOINT_SPLATLING_ID = 4030;

describe("resolveAllUniqueDamageTypes()", () => {
	test.each([
		["Squeezer", SQUEEZER_ID],
		["Ballpoint Splatling", BALLPOINT_SPLATLING_ID],
	] as const)("%s includes its secondary mode damage", (_, mainWeaponId) => {
		const damageTypes = resolveAllUniqueDamageTypes({
			analyzed: buildStats({
				weaponSplId: mainWeaponId,
				hasTacticooler: false,
			}),
			anyWeapon: { type: "MAIN", id: mainWeaponId },
		});

		expect(damageTypes).toContain("SECONDARY_MODE_MAX");
	});

	test.each([
		["Explosher", EXPLOSHER_ID],
		["Tri-Stringer", TRI_STRINGER_ID],
	] as const)("%s lists the combined damage first", (_, mainWeaponId) => {
		const damageTypes = resolveAllUniqueDamageTypes({
			analyzed: buildStats({
				weaponSplId: mainWeaponId,
				hasTacticooler: false,
			}),
			anyWeapon: { type: "MAIN", id: mainWeaponId },
		});

		expect(damageTypes[0]).toBe("COMBINED");
	});
});

const WAVE_BREAKER_ID = 7;
const CRAB_TANK_ID = 12;

describe("calculateDamage() special weapon damage rates", () => {
	// only the cannon (ExtraBombCore) and the wave use their own damage rate row, everything else is Default
	test.each([
		{
			why: "Crab Tank bullets",
			specialWeaponId: CRAB_TANK_ID,
			damageType: "SPECIAL_BULLET_MAX",
			receiver: "BulletUmbrellaCanopyNormal",
		},
		{
			why: "Wave Breaker device hits",
			specialWeaponId: WAVE_BREAKER_ID,
			damageType: "BOMB_DIRECT",
			receiver: "GreatBarrier_Barrier",
		},
	] as const)(
		"$why use the default damage rate",
		({ specialWeaponId, damageType, receiver }) => {
			const damages = calculate({
				specialWeaponId,
				damageType,
				preAnalyzed: buildStats({
					weaponSplId: exampleMainWeaponIdWithSpecialWeaponId(specialWeaponId),
					hasTacticooler: false,
				}),
			});

			const multiplier = damages
				.find((d) => d.receiver === receiver)!
				.damages.find((d) => !d.objectShredder)!.multipliers;

			expect(multiplier).toEqual([1]);
		},
	);
});

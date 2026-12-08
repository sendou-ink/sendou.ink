// twin-of: analyzer-hooks.ts@b55dc1f9d645
import { isDeepEqual } from "remeda";
import { type Accessor, createMemo } from "solid-js";
import { EMPTY_BUILD } from "~/features/builds/builds-constants";
import { abilities } from "~/modules/in-game-lists/abilities";
import type {
	Ability,
	AbilityWithUnknown,
	BuildAbilitiesTupleWithUnknown,
	MainWeaponId,
} from "~/modules/in-game-lists/types";
import { isAbility } from "~/modules/in-game-lists/utils";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { analyzerSearchParams } from "./analyzer-search-params";
import type { SpecialEffectType } from "./analyzer-types";
import { buildToAbilityPoints } from "./core/ability-points";
import { applySpecialEffects, SPECIAL_EFFECTS } from "./core/specialEffects";
import { buildStats } from "./core/stats";
import { buildIsEmpty } from "./core/utils";

/** Builds and their analysis from the search params; values are accessors, `handleChange` writes the params. */
export function useAnalyzeBuild(mainWeaponId: Accessor<MainWeaponId>) {
	const [params, setParams] = useSearchParamsTyped(analyzerSearchParams);

	// every param is decoded anew on any change, deep equality keeps an unchanged build from recomputing its stats
	const build = createMemo(() => params().build, { equals: isDeepEqual });
	const build2 = createMemo(
		() => (buildIsEmpty(build()) ? EMPTY_BUILD : params().build2),
		{ equals: isDeepEqual },
	);
	const ldeIntensity = createMemo(() => params().lde);
	const focused = createMemo(() => params().focused);
	const effects = createMemo(
		() => validatedEffects({ effects: params().effect, build: build() }),
		{ equals: isDeepEqual },
	);
	const effects2 = createMemo(
		() => validatedEffects({ effects: params().effect, build: build2() }),
		{ equals: isDeepEqual },
	);
	const allEffects = createMemo(() =>
		Array.from(new Set([...effects(), ...effects2()])),
	);

	const handleChange = ({
		newBuild = build(),
		newBuild2 = build2(),
		newLdeIntensity = ldeIntensity(),
		newEffects = allEffects(),
		newFocused = focused(),
	}: {
		newBuild?: BuildAbilitiesTupleWithUnknown;
		newBuild2?: BuildAbilitiesTupleWithUnknown;
		newLdeIntensity?: number;
		newEffects?: Array<SpecialEffectType>;
		newFocused?: 1 | 2 | 3;
	}) => {
		setParams({
			build: newBuild,
			build2: newBuild2,
			lde: newLdeIntensity,
			effect: newEffects,
			focused: newFocused,
		});
	};

	const abilityPoints = createMemo(() =>
		applySpecialEffects({
			abilityPoints: buildToAbilityPoints(build()),
			effects: effects(),
			ldeIntensity: ldeIntensity(),
		}),
	);
	const hasTacticooler = createMemo(() => effects().includes("TACTICOOLER"));
	const analyzed = createMemo(() =>
		buildStats({
			abilityPoints: abilityPoints(),
			weaponSplId: mainWeaponId(),
			mainOnlyAbilities: build()
				.map((row) => row[0])
				.filter(filterMainOnlyAbilities),
			hasTacticooler: hasTacticooler(),
		}),
	);

	const abilityPoints2 = createMemo(() =>
		applySpecialEffects({
			abilityPoints: buildToAbilityPoints(build2()),
			effects: effects2(),
			ldeIntensity: ldeIntensity(),
		}),
	);
	const analyzed2 = createMemo(() =>
		buildStats({
			abilityPoints: abilityPoints2(),
			weaponSplId: mainWeaponId(),
			mainOnlyAbilities: build2()
				.map((row) => row[0])
				.filter(filterMainOnlyAbilities),
			hasTacticooler: hasTacticooler(),
		}),
	);

	const focusedBuild = createMemo(() =>
		focused() === 1 ? build() : focused() === 2 ? build2() : null,
	);

	return {
		build,
		build2,
		focusedBuild,
		focused,
		mainWeaponId,
		handleChange,
		analyzed,
		analyzed2,
		abilityPoints,
		abilityPoints2,
		allEffects,
		ldeIntensity,
	};
}

function filterMainOnlyAbilities(
	ability: AbilityWithUnknown,
): ability is Ability {
	const abilityObj = abilities.find((a) => a.name === ability);
	return Boolean(abilityObj && abilityObj.type !== "STACKABLE");
}

function validatedEffects({
	effects,
	build,
}: {
	effects: Array<SpecialEffectType>;
	build: BuildAbilitiesTupleWithUnknown;
}) {
	const result: Array<SpecialEffectType> = [];

	const effectsNoDuplicates = [...new Set(effects)];
	const buildAbilities = build.flat();

	for (const effect of effectsNoDuplicates) {
		const effectObj = SPECIAL_EFFECTS.find((e) => e.type === effect);
		if (!effectObj) continue;

		// an ability effect can't be on unless the build has the ability
		if (isAbility(effect) && !buildAbilities.includes(effect)) {
			continue;
		}

		result.push(effect);
	}

	// LDE is always considered active when in the build
	if (buildAbilities.includes("LDE") && !result.includes("LDE")) {
		result.push("LDE");
	}

	return result;
}

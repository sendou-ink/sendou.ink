/**
 * A build's abilities: three gear pieces (head, clothes, shoes) of a main ability slot and three sub slots each,
 * stored as `Build.abilities` in the order the author picked them. The display order sorts them so builds
 * with the same abilities look the same, and the AP sums and signature are what the builds' stats and the
 * popular builds are counted from.
 */
import * as R from "remeda";
import {
	abilities,
	mainOnlyAbilitiesShort,
} from "~/modules/in-game-lists/abilities";
import type {
	Ability,
	BuildAbilitiesTuple,
} from "~/modules/in-game-lists/types";
import { invariant } from "~/utils/invariant";
import { MAIN_SLOT_AP } from "../../build-analyzer/analyzer-constants";
import {
	buildToAbilityPoints,
	isStackableAbility,
} from "../../build-analyzer/core/ability-points";

const abilityToIndex = R.mapToObj(abilities, (ability, index) => [
	ability.name,
	index,
]);

const mainOnlyAbilitiesSet = new Set(mainOnlyAbilitiesShort);

const abilitySorter = (a: Ability, b: Ability) =>
	abilityToIndex[a] - abilityToIndex[b];

/**
 * The abilities in display order. Stackable main abilities are reordered in reverse of the game's ability order
 * (main-only ones keep their gear) and the subs grouped by how often they appear, ties in the game's order, a
 * three of a kind filling a gear of its own. Then two gears swap their subs when that puts each one's main
 * ability on its own subs. Subs of an Ability Doubler gear stay on it, as only its own subs are doubled.
 */
export function sort(buildAbilities: BuildAbilitiesTuple): BuildAbilitiesTuple {
	const m1 = buildAbilities[0][0];
	const m2 = buildAbilities[1][0];
	const m3 = buildAbilities[2][0];
	const oldMainAbilities = [
		buildAbilities[0][0],
		buildAbilities[1][0],
		buildAbilities[2][0],
	];

	const sortedMainAbilities = [m1, m2, m3]
		.filter((ability) => !mainOnlyAbilitiesSet.has(ability as any))
		.sort(abilitySorter);
	const newMainAbilities = oldMainAbilities.map((ability) =>
		mainOnlyAbilitiesSet.has(ability as any)
			? ability
			: sortedMainAbilities.pop(),
	);

	const freeSubRows = subAbilitiesSorted(
		buildAbilities.filter((row) => !isAbilityDoublerRow(row)),
	);
	const subRows = buildAbilities.map((row) =>
		isAbilityDoublerRow(row)
			? subAbilitiesSorted([row])[0]
			: freeSubRows.shift()!,
	);

	return switchSubRowsIfBetter(
		newMainAbilities.map((mainAbility, i) => [
			mainAbility,
			...subRows[i],
		]) as BuildAbilitiesTuple,
	);
}

/**
 * AP of each ability in the build, counted like the analyzer does (Ability Doubler included), plus 10 AP for each
 * main-only ability (which the analyzer leaves out) so that builds differing only by them tell apart.
 */
export function pointSums(
	buildAbilities: BuildAbilitiesTuple,
): Array<[Ability, number]> {
	const sums = buildToAbilityPoints(buildAbilities);

	for (const row of buildAbilities) {
		const mainAbility = row[0];
		if (isStackableAbility(mainAbility)) continue;

		sums.set(mainAbility, (sums.get(mainAbility) ?? 0) + MAIN_SLOT_AP);
	}

	return [...sums.entries()] as Array<[Ability, number]>;
}

/**
 * The {@link pointSums} as a string, e.g. `ISM_38,ISS_19`, the same for every build with the same AP whatever
 * slots it reaches them with. Popular builds are counted by it.
 */
export function signature(buildAbilities: BuildAbilitiesTuple): string {
	return pointSums(buildAbilities)
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.map(([ability, ap]) => `${ability}_${ap}`)
		.join(",");
}

/** The AP of each ability in a {@link signature}, in its order (the most AP first). */
export function parseSignature(
	serialized: string,
): Array<{ ability: Ability; abilityPoints: number }> {
	return serialized.split(",").map((serializedAbility) => {
		const [ability, abilityPoints] = serializedAbility.split("_");
		invariant(ability, "ability is not defined");
		invariant(abilityPoints, "ability points are not defined");

		return {
			ability: ability as Ability,
			abilityPoints: Number(abilityPoints),
		};
	});
}

/** Ability Doubler only doubles the subs of its own row so they can't be moved elsewhere */
const isAbilityDoublerRow = (row: readonly Ability[]) => row[0] === "AD";

const sortAbilityCount = (a: [Ability, number], b: [Ability, number]) => {
	if (a[1] === b[1]) {
		return abilitySorter(a[0], b[0]);
	}

	return b[1] - a[1];
};
function subAbilitiesSorted(rows: Array<readonly Ability[]>): Ability[][] {
	const subAbilitiesUnsorted = rows.flatMap((row) => row.slice(1));

	const countsMap = new Map<Ability, number>();
	for (const ability of subAbilitiesUnsorted) {
		countsMap.set(ability, (countsMap.get(ability) ?? 0) + 1);
	}
	const counts = Array.from(countsMap).sort(sortAbilityCount);

	const subAbilities: Ability[][] = rows.map(() => []);
	while (counts.length > 0) {
		const [ability, count] = counts[0];
		if (count >= 3) {
			for (const row of subAbilities) {
				if (row.length === 0) {
					row.push(ability, ability, ability);
					counts[0][1] -= 3;
					break;
				}
			}
		} else if (count === 2) {
			let found = false;
			for (const row of subAbilities) {
				if (row.length === 0) {
					row.push(ability, ability);
					counts[0][1] -= 2;
					found = true;
					break;
				}
			}

			if (!found) {
				// treat them as singles
				counts.push([ability, 1]);
				counts.push([ability, 1]);
				counts.shift();
			}
		} else {
			let found = false;
			for (const row of subAbilities) {
				if (row.length < 3) {
					row.push(ability);
					counts[0][1] -= 1;
					found = true;
					break;
				}
			}
			if (!found) {
				throw new Error("Absurd state in ability sorting");
			}
		}

		if (counts[0][1] === 0) {
			counts.shift();
		}

		counts.sort(sortAbilityCount);
	}

	return subAbilities;
}

function switchSubRowsIfBetter(
	buildAbilities: BuildAbilitiesTuple,
): BuildAbilitiesTuple {
	const desiredMoves: [source: number, target: number][] = [];
	const rowsInvolvedInMove = new Set<number>();

	for (const [i, row] of buildAbilities.entries()) {
		if (rowsInvolvedInMove.has(i) || isAbilityDoublerRow(row)) continue;

		const [m, s1] = row;

		// already in a good place
		if (m === s1) continue;

		for (const [j, row2] of buildAbilities.entries()) {
			if (i === j || rowsInvolvedInMove.has(j) || isAbilityDoublerRow(row2)) {
				continue;
			}

			const [m2, s21] = row2;

			// already a nice row
			if (m2 === s21) {
				continue;
			}

			if (m2 === s1) {
				desiredMoves.push([i, j]);
				rowsInvolvedInMove.add(i);
				rowsInvolvedInMove.add(j);
				break;
			}
		}
	}

	for (const [source, target] of desiredMoves) {
		const temp = buildAbilities[source].slice(1);
		buildAbilities[source].splice(1, 3, ...buildAbilities[target].slice(1));
		buildAbilities[target].splice(1, 3, ...temp);
	}

	return buildAbilities;
}

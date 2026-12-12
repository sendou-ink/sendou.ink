import * as v from "valibot";
import { LFG } from "~/features/lfg/lfg-constants";
import { TIERS, type TierName } from "~/features/mmr/mmr-constants";
import { LUTI_DIVS } from "~/features/scrims/scrims-constants";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { numericEnum } from "~/utils/schema";

const TIER_NAMES = TIERS.map((tier) => tier.name) as [TierName, ...TierName[]];

// sorting happens client side, the loader never reads these
const FILTER_OPTIONS = { loader: false };

const nullableTier = () =>
	SP.param(v.nullable(v.picklist(TIER_NAMES)), FILTER_OPTIONS);
const nullableDiv = () =>
	SP.param(v.nullable(v.picklist(LUTI_DIVS)), FILTER_OPTIONS);

export const tournamentLfgSearchParams = SearchParams.define({
	weapons: SP.param(
		v.pipe(
			v.array(numericEnum(mainWeaponIds)),
			v.maxLength(LFG.MAX_WEAPON_FILTERS),
		),
		{ default: [], ...FILTER_OPTIONS },
	),
	plusTier: SP.param(
		v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3))),
		FILTER_OPTIONS,
	),
	minDiv: nullableDiv(),
	maxDiv: nullableDiv(),
	minCurrentTier: nullableTier(),
	maxCurrentTier: nullableTier(),
	minPeakTier: nullableTier(),
	maxPeakTier: nullableTier(),
	matchMode: SP.param(v.picklist(["ALL", "ANY"]), {
		default: "ALL",
		...FILTER_OPTIONS,
	}),
});

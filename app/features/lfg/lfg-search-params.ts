import * as v from "valibot";
import { TIERS, type TierName } from "~/features/mmr/mmr-constants";
import {
	languagesUnified,
	type UnifiedLanguageCode,
} from "~/modules/i18n/config";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { numericEnum } from "~/utils/schema";
import { LFG, LFG_TYPES } from "./lfg-constants";

const LANGUAGE_CODES = languagesUnified.map((language) => language.code) as [
	UnifiedLanguageCode,
	...UnifiedLanguageCode[],
];
const TIER_NAMES = TIERS.map((tier) => tier.name) as [TierName, ...TierName[]];

const MAX_PAGE = 1000;

const FILTER_OPTIONS = { loader: true, resets: ["page", "post"] };

/** The decoded values of {@link lfgSearchParams}, for the query taking them. */
export const lfgSearchParamsSchema = v.object({
	page: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_PAGE)),
	post: v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
	weapons: v.pipe(
		v.array(numericEnum(mainWeaponIds)),
		v.maxLength(LFG.MAX_WEAPON_FILTERS),
	),
	type: v.nullable(v.picklist(LFG_TYPES)),
	timezone: v.nullable(
		v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(12)),
	),
	language: v.nullable(v.picklist(LANGUAGE_CODES)),
	plusTier: v.nullable(
		v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3)),
	),
	minTier: v.nullable(v.picklist(TIER_NAMES)),
	maxTier: v.nullable(v.picklist(TIER_NAMES)),
});

const valueSchemas = lfgSearchParamsSchema.entries;

export const lfgSearchParams = SearchParams.define({
	page: SP.page({ max: MAX_PAGE, resets: ["post"] }),
	/** Post to jump to: the query serves the page containing it, overriding `page`. */
	post: SP.param(valueSchemas.post, { loader: true }),
	weapons: SP.param(valueSchemas.weapons, { default: [], ...FILTER_OPTIONS }),
	type: SP.param(valueSchemas.type, FILTER_OPTIONS),
	timezone: SP.param(valueSchemas.timezone, FILTER_OPTIONS),
	language: SP.param(valueSchemas.language, FILTER_OPTIONS),
	plusTier: SP.param(valueSchemas.plusTier, FILTER_OPTIONS),
	minTier: SP.param(valueSchemas.minTier, FILTER_OPTIONS),
	maxTier: SP.param(valueSchemas.maxTier, FILTER_OPTIONS),
});

export const lfgNewSearchParams = SearchParams.define({
	postId: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))), {
		loader: true,
	}),
});

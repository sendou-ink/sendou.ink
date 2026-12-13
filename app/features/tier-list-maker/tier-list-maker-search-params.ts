import * as v from "valibot";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import * as SearchParams from "~/modules/search-params/search-params";
import { codec, SP } from "~/modules/search-params/search-params";
import { modeShort } from "~/utils/schema";
import { TierList } from "./core/TierList";
import {
	tierListItemTypeSchema,
	tierListStateSerializedSchema,
} from "./tier-list-maker-schemas";

const tierListState = codec(
	v.custom<TierList>(() => true),
	{
		decode: (value) => {
			const serialized = parseSerializedJson(value);
			if (!serialized) return undefined;

			return new TierList({
				tiers: serialized.tiers,
				tierItems: Object.fromEntries(serialized.tierItems),
			});
		},
		encode: (list) =>
			JSON.stringify({
				tiers: list.tiers,
				tierItems: Object.entries(list.tierItems),
			}),
	},
);

export const tierListMakerSearchParams = SearchParams.define({
	state: SP.custom(tierListState, {
		default: new TierList(),
		loader: false,
		compress: true,
	}),
	type: SP.param(tierListItemTypeSchema, {
		default: "main-weapon",
		loader: false,
	}),
	title: SP.param(v.string(), { default: "", loader: false }),
	showTierHeaders: SP.param(v.boolean(), { default: true, loader: false }),
	hideAltKits: SP.param(v.boolean(), { default: false, loader: false }),
	hideAltSkins: SP.param(v.boolean(), { default: false, loader: false }),
	canAddDuplicates: SP.param(v.boolean(), { default: false, loader: false }),
	modes: SP.param(v.array(modeShort), {
		default: [...rankedModesShort],
		loader: false,
	}),
});

function parseSerializedJson(value: string) {
	let json: unknown;
	try {
		json = JSON.parse(value);
	} catch {
		return null;
	}

	const parsed = v.safeParse(tierListStateSerializedSchema, json);
	return parsed.success ? parsed.output : null;
}

import * as v from "valibot";
import { codec } from "~/modules/search-params/search-params";
import { timeString } from "~/utils/schema";
import { LUTI_DIVS } from "./scrims-constants";

export const timeRangeSchema = v.object({
	start: timeString,
	end: timeString,
});

export const divsBaseSchema = v.pipe(
	v.object({
		min: v.nullable(v.picklist(LUTI_DIVS)),
		max: v.nullable(v.picklist(LUTI_DIVS)),
	}),
	v.check((div) => {
		if (!div) return true;

		if (div.max && !div.min) return false;
		if (div.min && !div.max) return false;

		return true;
	}, "forms:errors.divBothOrNeither"),
);

/** @internal */
export const divsSchema = v.pipe(divsBaseSchema, v.transform(normalizeDivs));

function normalizeDivs<T extends { min: string | null; max: string | null }>(
	divs: T,
): T {
	if (!divs.min || !divs.max) return divs;

	const minIndex = LUTI_DIVS.indexOf(divs.min as (typeof LUTI_DIVS)[number]);
	const maxIndex = LUTI_DIVS.indexOf(divs.max as (typeof LUTI_DIVS)[number]);
	if (minIndex === -1 || maxIndex === -1) return divs;

	if (maxIndex > minIndex) {
		return { ...divs, min: divs.max, max: divs.min };
	}

	return divs;
}

export const timeRangeCodec = codec(v.nullable(timeRangeSchema), {
	decode: (encoded) => {
		if (encoded[5] !== "-") return null;

		return { start: encoded.slice(0, 5), end: encoded.slice(6) };
	},
	encode: (timeRange) =>
		timeRange === null ? "" : `${timeRange.start}-${timeRange.end}`,
});

export const divsCodec = codec(v.nullable(divsBaseSchema), {
	decode: (encoded) => {
		const [max, min] = encoded.split("-");

		return normalizeDivs({
			max: max ?? null,
			min: min ?? null,
		});
	},
	encode: (divs) => (divs === null ? "" : `${divs.max}-${divs.min}`),
});

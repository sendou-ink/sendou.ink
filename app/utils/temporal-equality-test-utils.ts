import { expect } from "vitest";
import { isDeepEqual } from "./deep-equal";

/** Makes every matcher tell Temporal objects apart: to `toMatchObject` any two of the same type are equal, as they have no properties of their own. */
export function compareTemporalByValue() {
	expect.addEqualityTesters([
		(a: unknown, b: unknown) =>
			isTemporal(a) && isTemporal(b) ? isDeepEqual(a, b) : undefined,
	]);
}

function isTemporal(value: unknown) {
	return Object.prototype.toString.call(value).startsWith("[object Temporal.");
}

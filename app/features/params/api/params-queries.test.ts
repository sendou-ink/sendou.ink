import { describe, expect, test } from "vitest";
import { readQuery } from "~/utils/Test";
import * as queries from "./params-queries";

describe("weaponParams", () => {
	test.each([
		{ slug: "splattershot", kind: "main" },
		{ slug: "splat-bomb", kind: "sub" },
		{ slug: "trizooka", kind: "special" },
	])("finds $slug as a $kind weapon", async ({ slug, kind }) => {
		const data = await readQuery(() => queries.weaponParams(slug));

		expect(data.slug).toBe(slug);
		expect(data.kind).toBe(kind);
		expect(data.categoryWeaponIds).toContain(data.weaponId);
	});

	test.each([
		{ why: "no weapon", slug: "not-a-weapon" },
		{
			why: "a weapon sharing another's parameters",
			slug: "hero-shot-replica",
		},
		{ why: "a crafted call, no text", slug: 1 as unknown as string },
	])("is not found for the slug of $why", async ({ slug }) => {
		await expect(
			readQuery(() => queries.weaponParams(slug)),
		).rejects.toMatchObject({ status: 404 });
	});
});

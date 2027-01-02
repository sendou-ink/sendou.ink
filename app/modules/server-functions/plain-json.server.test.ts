import { describe, expect, test } from "vitest";
import { plainJson, plainJsonHydrationPlugin } from "./plain-json.server";

describe("plainJson", () => {
	test("leaves out undefined fields at any depth without writing to the value", () => {
		const value = {
			id: 1,
			name: undefined,
			members: [{ id: 2, note: undefined }, { id: 3 }],
		};

		const plain = plainJson(value);

		expect(Object.keys(plain)).toEqual(["id", "members"]);
		expect(Object.keys(plain.members[0])).toEqual(["id"]);
		expect(plain.members[1]).toBe(value.members[1]);
		expect(Object.keys(value)).toContain("name");
	});

	test("returns a value without undefined fields itself", () => {
		const value = { id: 1, tags: ["a"], nested: { ok: true, none: null } };

		expect(plainJson(value)).toBe(value);
	});

	test.each([
		{
			why: "a date",
			value: { at: Temporal.Instant.fromEpochMilliseconds(0), gone: undefined },
		},
		{ why: "a map", value: { map: new Map([[1, 2]]) } },
		{ why: "a promise", value: { later: Promise.resolve(1) } },
		{ why: "NaN", value: { score: Number.NaN } },
		{ why: "a hole in an array", value: [1, undefined, 3] },
		{ why: "a __proto__ key", value: JSON.parse('{"__proto__":{"a":1}}') },
	])("leaves $why to Solid's serializer", ({ value }) => {
		expect(plainJson(value)).toBe(value);
		expect(plainJsonHydrationPlugin.test(value)).toBe(false);
	});

	test("leaves a cyclic value to Solid's serializer", () => {
		const value: Record<string, unknown> = {};
		value.self = value;

		expect(plainJson(value)).toBe(value);
		expect(plainJsonHydrationPlugin.test(value)).toBe(false);
	});
});

describe("plainJsonHydrationPlugin", () => {
	test("writes a literal that can't close its script and reads back the same", () => {
		const value = {
			text: "</script><!--\u2028\u2029",
			gone: undefined,
			list: [1, "ä", null],
		};

		expect(plainJsonHydrationPlugin.test(value)).toBe(true);
		const literal = plainJsonHydrationPlugin.serialize(
			plainJsonHydrationPlugin.parse.sync(value),
		);

		expect(literal).not.toContain("<");
		// biome-ignore lint/security/noGlobalEval: how the browser reads it
		expect(globalThis.eval(literal)).toEqual(value);
	});

	test.each([null, undefined, "text", 5])("leaves %s to Solid", (value) => {
		expect(plainJsonHydrationPlugin.test(value)).toBe(false);
	});
});

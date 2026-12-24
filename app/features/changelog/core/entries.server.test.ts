import { describe, expect, test } from "vitest";
import * as Entries from "./entries.server";

describe("Entries.allEntries", () => {
	test("parses every committed changelog entry", () => {
		expect(() => Entries.allEntries()).not.toThrow();
	});

	test("gives every entry a headline", () => {
		for (const entry of Entries.allEntries()) {
			expect(entry.headline).not.toBe("");
		}
	});

	test("gives every entry the day it was added", () => {
		for (const entry of Entries.allEntries()) {
			expect(entry.addedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		}
	});

	test("reads entries that list many nav items", () => {
		const entries = Entries.allEntries();

		expect(
			entries.some((entry) => (entry.navItems?.length ?? 0) > 1),
		).toBeTruthy();
	});
});

describe("Entries.newestFeatures", () => {
	test("returns the last feature entries, newest first", () => {
		const features = Entries.allEntries().filter(
			(entry) => entry.type === "feature",
		);

		expect(Entries.newestFeatures(3)).toEqual(features.slice(-3).reverse());
	});
});

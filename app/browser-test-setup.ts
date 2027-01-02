import { afterEach, expect } from "vitest";
import { allEntries, catalogFor } from "~/modules/i18n/catalog";
import { GAME_NAMESPACES } from "~/modules/i18n/config";
import { resources } from "~/modules/i18n/resources.browser";
import { readTemporalNowFromDate } from "~/utils/clock-test-utils";
import { compareTemporalByValue } from "~/utils/temporal-equality-test-utils";

import "~/styles/vars.css";
import "~/styles/normalize.css";
import "~/styles/common.css";
import "~/styles/utils.css";

const SOLID_DIAGNOSTIC = /^\[[A-Z][A-Z_]+\]|Hydration/;

readTemporalNowFromDate();
compareTemporalByValue();

document.documentElement.classList.add("dark");
document.documentElement.style.setProperty("--popover-boundary-top", "0px");
document.documentElement.style.setProperty("--popover-boundary-bottom", "0px");

const englishResources = resources as unknown as Parameters<
	typeof catalogFor
>[0];
(window as unknown as Record<string, unknown>).__I18N_DEV__ = {
	languages: ["en"],
	catalog: catalogFor(
		englishResources,
		["en"],
		allEntries(englishResources, Object.keys(resources.en)),
	),
	game: Object.fromEntries(
		GAME_NAMESPACES.map((namespace) => [
			namespace,
			englishResources.en?.[namespace] ?? {},
		]),
	),
};

// Solid's dev build reports reactivity defects and hydration problems on the console, every one fails the test
const diagnostics: string[] = [];
for (const level of ["warn", "error"] as const) {
	// biome-ignore lint/suspicious/noConsole: wraps the console to collect Solid's diagnostics
	const original = console[level].bind(console);
	console[level] = (...args: unknown[]) => {
		const message = args.map(String).join(" ");
		if (SOLID_DIAGNOSTIC.test(message)) diagnostics.push(message);
		original(...args);
	};
}

afterEach(() => {
	const reported = diagnostics.splice(0);
	expect(reported, "Solid diagnostics").toEqual([]);
});

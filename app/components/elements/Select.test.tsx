import { AsyncLocalStorage } from "node:async_hooks";
import type { JSX } from "@solidjs/web";
import { renderToStream, renderToString } from "@solidjs/web";
import { createInstance } from "i18next";
import { createMemo } from "solid-js";
import { describe, expect, test } from "vitest";
import { config } from "~/modules/i18n/config";
import { resources } from "~/modules/i18n/resources.server";
import {
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
	searchContains,
} from "./Select";

const SEASONS = [
	{ id: 2, name: "Season 2" },
	{ id: 1, name: "Season 1" },
];

function SeasonItem(props: { season: (typeof SEASONS)[number] }) {
	return (
		<SendouSelectItem id={props.season.id}>
			{props.season.name}
		</SendouSelectItem>
	);
}

describe("SendouSelect", () => {
	test("server renders the selected item's content in the trigger", () => {
		const html = renderInRequest(() => (
			<SendouSelect
				label="Season"
				items={SEASONS}
				selectedKey={1}
				placeholder="Pick a season"
			>
				{(season: (typeof SEASONS)[number]) => (
					<SendouSelectItem id={season.id}>{season.name}</SendouSelectItem>
				)}
			</SendouSelect>
		));

		expect(html).toContain("Season 1");
		expect(html).not.toContain("data-placeholder");
		expect(html).not.toContain("Pick a season");
	});

	test("server renders the selection of items still loading", async () => {
		function SeasonSelect() {
			const seasons = createMemo(async () => {
				await Promise.resolve();
				return SEASONS;
			});

			return (
				<SendouSelect
					label="Season"
					items={seasons()}
					selectedKey={1}
					placeholder="Pick a season"
				>
					{(season: (typeof SEASONS)[number]) => (
						<SendouSelectItem id={season.id}>{season.name}</SendouSelectItem>
					)}
				</SendouSelect>
			);
		}

		const html = await inRequest(() => renderToStream(() => <SeasonSelect />));

		expect(html).not.toContain("data-placeholder");
		expect(html).not.toContain("Pick a season");
	});

	test("server renders the selection rendered through a wrapper component", () => {
		const html = renderInRequest(() => (
			<SendouSelect label="Season" selectedKey={1} placeholder="Pick a season">
				{SEASONS.map((season) => (
					<SeasonItem season={season} />
				))}
			</SendouSelect>
		));

		expect(html).toContain("Season 1");
		expect(html).not.toContain("Pick a season");
	});

	test("server renders the placeholder and no options without a selection", () => {
		const html = renderInRequest(() => (
			<SendouSelect label="Season" items={SEASONS} placeholder="Pick a season">
				{(season: (typeof SEASONS)[number]) => (
					<SendouSelectItemSection heading="2023">
						<SendouSelectItem id={season.id}>{season.name}</SendouSelectItem>
					</SendouSelectItemSection>
				)}
			</SendouSelect>
		));

		expect(html).toContain("Pick a season");
		expect(html).not.toContain('role="option"');
		expect(html).not.toContain('role="group"');
	});
});

describe("searchContains", () => {
	test.each([
		{ why: "space for a dash", value: "Ink-wash Shirt", substring: "ink wash" },
		{
			why: "dash for a space",
			value: "Splattershot Jr. Pro",
			substring: "jr.-pro",
		},
		{
			why: "en dash for a dash",
			value: "Tri-Slosher",
			substring: "tri–slosher",
		},
		{
			why: "diacritics and case",
			value: "Pokémon Shirt",
			substring: "POKEMON",
		},
	])("matches $why", ({ value, substring }) => {
		expect(searchContains(value, substring)).toBe(true);
	});

	test("does not match a different name", () => {
		expect(searchContains("Ink-wash Shirt", "ink washer")).toBe(false);
	});
});

function renderInRequest(fn: () => JSX.Element) {
	return inRequest(() => renderToString(fn));
}

/** Runs `render` inside a request event carrying the i18next instance, as the server render has. */
function inRequest<T>(render: () => T): T {
	const i18n = createInstance();
	void i18n.init({ ...config, resources, lng: "en", initAsync: false });
	const requestContext = new AsyncLocalStorage<{
		locals: { i18n: typeof i18n };
	}>();
	const globals = globalThis as Record<symbol, unknown>;
	const requestContextKey = Symbol.for("solid.RequestContext");
	const previous = globals[requestContextKey];
	globals[requestContextKey] = requestContext;

	try {
		return requestContext.run({ locals: { i18n } }, render);
	} finally {
		globals[requestContextKey] = previous;
	}
}

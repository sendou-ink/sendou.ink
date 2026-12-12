import { createRouter, memoryHistory } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createSignal, onSettled } from "solid-js";
import { SendouToastRegion } from "~/components/elements/Toast";
import { Theme, ThemeProvider } from "~/features/theme/core/provider";
import { StaticMatchesProvider } from "~/glue/matches";
import { allEntries, catalogFor } from "~/modules/i18n/catalog";
import * as Compiled from "~/modules/i18n/compiled";
import { GAME_NAMESPACES } from "~/modules/i18n/config";
import { resources } from "~/modules/i18n/resources.browser";
import type { ShowcaseSectionId } from "../showcase-sections";
import { ShowcaseSection } from "./ShowcaseSections";

const englishResources = resources as unknown as Parameters<
	typeof catalogFor
>[0];
Compiled.provide({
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
});

/**
 * A section of the components showcase rendered outside the app, by the docs site (`docs/site`):
 * gives it the translations, router and theme the app's root would, the theme following the docs site's.
 */
export function ShowcaseRoot(props: {
	sectionId: ShowcaseSectionId;
	/** `ComponentRow` label → the syntax highlighted source of its example (HTML). */
	examples: Record<string, string>;
}) {
	const Router = createRouter({
		routes: [
			{
				path: "/*rest",
				component: () => (
					<DocsThemeProvider>
						<ShowcaseSection id={props.sectionId} examples={props.examples} />
						<SendouToastRegion />
					</DocsThemeProvider>
				),
			},
		],
		history: memoryHistory("/"),
	});

	return (
		<Router>
			{(routerProps) => (
				<StaticMatchesProvider
					matches={[
						{
							id: "root",
							pathname: "/",
							params: {},
							handle: undefined,
							module: undefined,
							data: {},
							loaderData: {},
							error: undefined,
							info: undefined,
						},
					]}
				>
					{routerProps.children}
				</StaticMatchesProvider>
			)}
		</Router>
	);
}

function DocsThemeProvider(props: { children: JSX.Element }) {
	const [docsTheme, setDocsTheme] = createSignal<string | undefined>(undefined);

	// Starlight keeps the chosen theme in `<html data-theme>`
	onSettled(() => {
		const read = () => setDocsTheme(document.documentElement.dataset.theme);
		read();
		const observer = new MutationObserver(read);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["data-theme"],
		});

		return () => observer.disconnect();
	});

	return (
		<ThemeProvider
			themeSource="static"
			specifiedTheme={docsTheme() === "light" ? Theme.LIGHT : Theme.DARK}
		>
			{props.children}
		</ThemeProvider>
	);
}

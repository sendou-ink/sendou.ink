import { createSignal, For, flush } from "solid-js";
import { afterEach, expect, test, vi } from "vitest";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { render } from "~/utils/test-render";
import { updateDrafts } from "../translate-drafts";
import {
	draftsPersisted,
	previewLanguagePersisted,
} from "../translate-persisted";
import { TranslationPreview } from "./TranslationPreview";

const SOURCE = "{{count}} Sets";

vi.mock("~/modules/i18n/compiled", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/modules/i18n/compiled")>()),
	languages: () => ["de"],
}));
vi.mock("../api/translate-queries", () => ({
	translationCatalog: async () => ({
		language: "de",
		english: { common: { sets: "{{count}} Sets" } },
		translations: { common: { sets: "{{count}} Sets" } },
		inherited: {},
	}),
}));

afterEach(() => {
	PersistedState.write(previewLanguagePersisted, null);
	PersistedState.writeMapEntry(draftsPersisted, "de", {});
});

test("replaces a text once with a draft that contains it", async () => {
	draftSets("{{count}} gewonnene Sets");
	const { screen, setCount } = await renderSets();

	await expect.element(text(screen)).toHaveTextContent("2 gewonnene Sets");

	setCount(6);
	flush();

	await expect.element(text(screen)).toHaveTextContent("6 gewonnene Sets");
});

test("keeps a replaced text as it is when its element is moved", async () => {
	draftSets("{{count}} gewonnene Sets");
	const { screen, reverse } = await renderSets();
	await expect.element(text(screen)).toHaveTextContent("2 gewonnene Sets");

	reverse();
	flush();
	await nextFrame();

	expect(text(screen).element().textContent).toBe("2 gewonnene Sets");
});

test("follows a changed draft and brings the site's text back once it is discarded", async () => {
	draftSets("{{count}} gewonnene Sets");
	const { screen } = await renderSets();
	await expect.element(text(screen)).toHaveTextContent("2 gewonnene Sets");

	draftSets("{{count}} neue Sets");
	flush();
	await expect.element(text(screen)).toHaveTextContent("2 neue Sets");

	updateDrafts({ language: "de", namespace: "common", drafts: { sets: null } });
	flush();
	await expect.poll(() => text(screen).element().textContent).toBe("2 Sets");
});

test("leaves texts marked as not translatable alone", async () => {
	draftSets("{{count}} gewonnene Sets");
	const { screen } = await renderSets();

	await expect.element(text(screen)).toHaveTextContent("2 gewonnene Sets");
	expect(screen.getByTestId("marked").element().textContent).toBe("9 Sets");
});

type Screen = Awaited<ReturnType<typeof render>>;

const text = (screen: Screen) => screen.getByTestId("sets");

function draftSets(value: string) {
	updateDrafts({
		language: "de",
		namespace: "common",
		drafts: { sets: { value, source: SOURCE } },
	});
}

async function renderSets() {
	PersistedState.write(previewLanguagePersisted, "de");
	const [count, setCount] = createSignal(2);
	const [ids, setIds] = createSignal(["sets", "other"]);

	const screen = await render(() => (
		<>
			<For each={ids()}>
				{(id) => (
					<p data-testid={id}>
						{id === "sets" ? `${count()} Sets` : "Something else"}
					</p>
				)}
			</For>
			<section translate="no">
				<p data-testid="marked">9 Sets</p>
			</section>
			<TranslationPreview />
		</>
	));

	return {
		screen,
		setCount,
		reverse: () => setIds((current) => current.toReversed()),
	};
}

function nextFrame() {
	return new Promise((resolve) => requestAnimationFrame(resolve));
}

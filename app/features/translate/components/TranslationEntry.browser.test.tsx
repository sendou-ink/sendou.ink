import { createSignal, flush } from "solid-js";
import { afterEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { render } from "~/utils/test-render";
import type { TranslationEntry as Entry } from "../core/TranslationEntries.server";
import { draftsPersisted } from "../translate-persisted";
import { TranslationEntry } from "./TranslationEntry";

afterEach(() => {
	PersistedState.writeMapEntry(draftsPersisted, "de", {});
});

test("keeps the focused text field when saving makes the entry anew", async () => {
	const [entry, setEntry] = createSignal(entryOf());
	const screen = await render(() => (
		<TranslationEntry entry={entry()} language="de" />
	));
	const textarea = screen.getByRole("textbox").element();

	await userEvent.fill(textarea, "Sichern");
	setEntry(entryOf());
	flush();

	expect(screen.getByRole("textbox").element()).toBe(textarea);
	expect(document.activeElement).toBe(textarea);
});

function entryOf(): Entry {
	return {
		id: "save",
		namespace: "common",
		isPlural: false,
		forms: [{ key: "save", source: "Save", translation: "Speichern" }],
		usage: null,
	} as unknown as Entry;
}

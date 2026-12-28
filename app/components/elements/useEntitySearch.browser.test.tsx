import { createSignal, flush } from "solid-js";
import { expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { type EntitySearch, useEntitySearch } from "./useEntitySearch";

test("a preselected item replaced by one with the same id keeps the user's pick", async () => {
	const [initialItem, setInitialItem] = createSignal({ id: 1 });
	let search!: EntitySearch<{ id: number }>;

	function Search() {
		search = useEntitySearch({
			load: async () => [],
			parseResults: () => [],
			initialItem,
			initialSelectedId: () => initialItem().id,
		});

		return <p data-testid="selected">{search.selectedKey()}</p>;
	}

	const screen = await render(() => <Search />);
	const selected = screen.getByTestId("selected");
	await expect.element(selected).toHaveTextContent("1");

	search.onSelectionChange(5);
	flush();
	setInitialItem({ id: 1 });
	flush();
	await expect.element(selected).toHaveTextContent("5");

	setInitialItem({ id: 7 });
	flush();
	await expect.element(selected).toHaveTextContent("7");
});

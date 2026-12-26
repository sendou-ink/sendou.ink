import { flush } from "solid-js";
import { expect, test } from "vitest";
import { render } from "~/utils/test-render";
import {
	TierListProvider,
	useTierListState,
} from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import { TierListDndProvider } from "../tier-list-maker-dnd";
import { ItemPool } from "./ItemPool";

type State = ReturnType<typeof useTierListState>;

test("keeps the images of the items left in the pool when one is placed", async () => {
	const { screen } = await renderPool();
	const pool = screen.getByTestId("item-pool").element();
	const images = [...pool.querySelectorAll("img")];

	await screen.getByRole("button").first().click();
	flush();

	const imagesAfter = [...pool.querySelectorAll("img")];
	expect(imagesAfter.length).toBe(images.length - 1);
	expect(imagesAfter.every((image) => images.includes(image))).toBe(true);
});

test("keeps the default tier selected when another one is dragged to the top", async () => {
	const { state } = await renderPool();
	const [topTier, secondTier] = state.params.state.tiers.map((tier) => tier.id);

	state.handleDragEnd({
		activeId: DragIds.tierSortableId(topTier),
		overId: DragIds.tierSortableId(secondTier),
	});
	flush();

	expect(state.params.state.tiers[0].id).toBe(secondTier);
	expect(state.selectedTierId()).toBe(topTier);
});

async function renderPool() {
	let state!: State;
	function Pool() {
		state = useTierListState();

		return <ItemPool items={state.availableItems()} />;
	}
	const screen = await render(() => (
		<TierListProvider>
			<TierListDndProvider renderOverlay={() => null}>
				<Pool />
			</TierListDndProvider>
		</TierListProvider>
	));
	state.setPlacementMode("click");
	flush();

	return { screen, state };
}

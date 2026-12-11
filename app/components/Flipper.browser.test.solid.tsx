// twin-of: Flipper.browser.test.tsx@16ddce55f831
// twin-of: Flipper.browser.test.tsx@0
import { createSignal, For, flush } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render.solid";
import { Flipper } from "./Flipper";

async function renderList(initialIds: string[]) {
	const [ids, setIds] = createSignal(initialIds);
	const screen = await render(() => (
		<Flipper flipKey={ids().join()}>
			<For each={ids()}>
				{(id) => (
					<div data-flip-id={id} style={{ height: "40px" }}>
						{id}
					</div>
				)}
			</For>
		</Flipper>
	));

	return {
		screen,
		rerender: (next: string[]) => {
			setIds(next);
			flush();
		},
	};
}

function itemById(id: string) {
	return document.querySelector<HTMLElement>(`[data-flip-id="${id}"]`)!;
}

function startingKeyframe(element: HTMLElement) {
	const [animation] = element.getAnimations();
	return (animation?.effect as KeyframeEffect | undefined)?.getKeyframes()[0];
}

describe("Flipper", () => {
	test("slides a moved item from its old position", async () => {
		const { rerender } = await renderList(["a", "b"]);

		rerender(["b", "a"]);

		expect(startingKeyframe(itemById("a"))?.translate).toBe("0px -40px");
		expect(startingKeyframe(itemById("b"))?.translate).toBe("0px 40px");
	});

	test("restarts an interrupted slide from where the item visually is", async () => {
		const { rerender } = await renderList(["a", "b", "c"]);

		rerender(["c", "a", "b"]);
		for (const animation of document.getAnimations()) {
			animation.pause();
			animation.currentTime = 0;
		}

		rerender(["b", "c", "a"]);

		expect(itemById("a").getAnimations()).toHaveLength(1);
		expect(startingKeyframe(itemById("a"))?.translate).toBe("0px -80px");
	});

	test("fades in an added item", async () => {
		const { rerender } = await renderList(["a"]);

		rerender(["a", "b"]);

		expect(startingKeyframe(itemById("b"))?.opacity).toBe("0");
		expect(itemById("a").getAnimations()).toHaveLength(0);
	});

	test("keeps a removed item in place as an inert ghost until it has faded out", async () => {
		const { screen, rerender } = await renderList(["a", "b"]);

		rerender(["a"]);

		const ghost = screen.getByText("b").element() as HTMLElement;
		expect(ghost.inert).toBe(true);
		expect(ghost.getAttribute("aria-hidden")).toBe("true");
		expect(ghost.getBoundingClientRect().top).toBe(
			itemById("a").getBoundingClientRect().bottom,
		);

		await Promise.all(ghost.getAnimations().map((a) => a.finished));
		await expect.poll(() => ghost.isConnected).toBe(false);
	});

	test("does not animate when the flip key is unchanged", async () => {
		const [ids, setIds] = createSignal(["a"]);
		await render(() => (
			<Flipper flipKey="same">
				<For each={ids()}>{(id) => <div data-flip-id={id}>{id}</div>}</For>
			</Flipper>
		));

		setIds(["b", "a"]);
		flush();

		expect(itemById("a").getAnimations()).toHaveLength(0);
		expect(itemById("b").getAnimations()).toHaveLength(0);
	});
});

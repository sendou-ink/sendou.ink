import { onSettled } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { render, renderByNavigation } from "./test-render";
import { whenAttached } from "./when-attached";

/** Logs whether its element is in the document in its effect and in `whenAttached`. */
function Probe(props: {
	onEffect: (isConnected: boolean) => void;
	onAttached: (isConnected: boolean) => void;
	onCleanup: () => void;
}) {
	let element!: HTMLDivElement;

	onSettled(() => {
		props.onEffect(element.isConnected);

		return whenAttached(
			() => element,
			() => {
				props.onAttached(element.isConnected);

				return props.onCleanup;
			},
		);
	});

	return <div ref={element}>Probe</div>;
}

describe("whenAttached", () => {
	test("runs right away for an element in the document, its cleanup with the effect's", async () => {
		const calls = {
			onEffect: vi.fn(),
			onAttached: vi.fn(),
			onCleanup: vi.fn(),
		};

		const screen = await render(() => <Probe {...calls} />);

		expect(calls.onEffect).toHaveBeenCalledExactlyOnceWith(true);
		expect(calls.onAttached).toHaveBeenCalledExactlyOnceWith(true);
		expect(calls.onCleanup).not.toHaveBeenCalled();

		screen.unmount();

		expect(calls.onCleanup).toHaveBeenCalledOnce();
	});

	test("waits for a page reached by a link to be swapped in", async () => {
		const calls = {
			onEffect: vi.fn(),
			onAttached: vi.fn(),
			onCleanup: vi.fn(),
		};

		const screen = await renderByNavigation(() => <Probe {...calls} />);

		// what makes the wait needed, once this is `true` the helper and its uses can go
		expect(calls.onEffect).toHaveBeenCalledExactlyOnceWith(false);
		await expect.poll(() => calls.onAttached.mock.calls).toEqual([[true]]);

		screen.unmount();

		expect(calls.onCleanup).toHaveBeenCalledOnce();
	});
});

import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "~/utils/test-render";
import { LookingColumns } from "./LookingColumns";

const NARROW_WIDTH = 400;
const WIDE_WIDTH = 1000;

async function renderColumns(
	width: number,
	received: JSX.Element | null = <div>Received group</div>,
) {
	return render(() => (
		<div style={{ "container-type": "inline-size", width: `${width}px` }}>
			<LookingColumns
				flipKey={null}
				own={{ memberCount: 1, content: <div>Own group</div> }}
				invited={<div>Invited group</div>}
				available={<div style={{ height: "600px" }}>Available group</div>}
				availableCount={1}
				received={received}
				receivedCount={1}
			/>
		</div>
	));
}

function ColumnsWithRemovableReceivedCard() {
	const [receivedIds, setReceivedIds] = createSignal([1, 2]);

	return (
		<div
			style={{ "container-type": "inline-size", width: `${NARROW_WIDTH}px` }}
		>
			<button type="button" onClick={() => setReceivedIds([1])}>
				Remove
			</button>
			<LookingColumns
				flipKey={receivedIds()}
				own={null}
				invited={null}
				available={<div>Available group</div>}
				availableCount={1}
				received={
					<For each={receivedIds()}>
						{(id) => (
							<div data-flip-id={id} style={{ height: "50px" }}>
								Received group {id}
							</div>
						)}
					</For>
				}
				receivedCount={receivedIds().length}
			/>
		</div>
	);
}

function pane(name: "groups" | "received" | "own") {
	return document.querySelector<HTMLElement>(`[data-pane="${name}"]`)!;
}

async function waitUntilPaneInView(name: "groups" | "received" | "own") {
	const strip = pane(name).closest<HTMLElement>("[class*='strip']")!;
	await vi.waitFor(() => {
		expect(
			Math.abs(
				pane(name).getBoundingClientRect().left -
					strip.getBoundingClientRect().left,
			),
		).toBeLessThan(1);
	}, 3000);
}

describe("LookingColumns", () => {
	test("puts the invited groups under the own group on wide screens", async () => {
		const screen = await renderColumns(WIDE_WIDTH);

		const own = screen.getByText("Own group").element().getBoundingClientRect();
		const invited = screen
			.getByText("Invited group")
			.element()
			.getBoundingClientRect();
		const available = screen
			.getByText("Available group")
			.element()
			.getBoundingClientRect();

		expect(invited.left).toBe(own.left);
		expect(invited.top).toBeGreaterThan(own.bottom);
		expect(invited.top).toBeLessThan(available.bottom);
		expect(available.left).toBeGreaterThan(own.right);
	});

	test("leaves the received column out for a visitor who can't be invited", async () => {
		const screen = await renderColumns(
			WIDE_WIDTH,
			<Show when={false}>Received group</Show>,
		);

		await expect.element(screen.getByText("Available group")).toBeVisible();
		expect(pane("received")).toBeNull();
	});

	test("selects the tab of the pane scrolled into view", async () => {
		const screen = await renderColumns(NARROW_WIDTH);

		pane("received").scrollIntoView({ inline: "start", block: "nearest" });

		await expect
			.element(screen.getByRole("tab").nth(1))
			.toHaveAttribute("aria-selected", "true");
	});

	test("scrolls to a tab's pane when it is clicked", async () => {
		const screen = await renderColumns(NARROW_WIDTH);

		await userEvent.click(screen.getByRole("tab").nth(2));

		await waitUntilPaneInView("own");
		await expect
			.element(screen.getByRole("tab").nth(2))
			.toHaveAttribute("aria-selected", "true");
	});

	test("keeps a card fading out of a pane out of view from widening the page", async () => {
		const screen = await render(() => <ColumnsWithRemovableReceivedCard />);
		const pageWidth = document.documentElement.scrollWidth;

		await userEvent.click(screen.getByRole("button", { name: "Remove" }));

		expect(document.documentElement.scrollWidth).toBe(pageWidth);
	});
});

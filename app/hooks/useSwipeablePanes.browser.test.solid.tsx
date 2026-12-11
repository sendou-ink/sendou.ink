// twin-of: useSwipeablePanes.browser.test.tsx@67885cb11c9d
// twin-of: useSwipeablePanes.browser.test.tsx@0
import { createSignal, For } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabPanels,
	SendouTabs,
} from "~/components/elements/Tabs";
import { render } from "~/utils/test-render.solid";

const NARROW_WIDTH = 400;
const WIDE_WIDTH = 1000;

type PaneKey = "zero" | "one" | "two" | "three";

const DEFAULT_PANES: PaneKey[] = ["one", "two", "three"];

function SwipeableTabs(props: {
	width?: number;
	panes?: PaneKey[];
	paneHeight?: number;
	defaultSelectedKey?: PaneKey;
	selectedKey?: PaneKey;
	onSelectionChange?: (key: PaneKey) => void;
	spaceAbove?: number;
}) {
	const panes = () => props.panes ?? DEFAULT_PANES;

	return (
		<div style={{ width: `${props.width ?? NARROW_WIDTH}px` }}>
			<div style={{ height: `${props.spaceAbove ?? 0}px` }} />
			<SendouTabs
				swipeable
				defaultSelectedKey={props.defaultSelectedKey}
				selectedKey={props.selectedKey}
				onSelectionChange={(key) => props.onSelectionChange?.(key as PaneKey)}
			>
				<SendouTabList>
					<For each={panes()}>
						{(key) => <SendouTab id={key}>Tab {key}</SendouTab>}
					</For>
				</SendouTabList>
				<SendouTabPanels>
					<For each={panes()}>
						{(key) => (
							<SendouTabPanel id={key}>
								<div
									style={{
										height: `${key === "one" ? (props.paneHeight ?? 100) : 100}px`,
									}}
								>
									Panel {key}
									<input
										aria-label={`Hidden input ${key}`}
										style={{
											position: "absolute",
											width: "1px",
											height: "1px",
										}}
									/>
								</div>
							</SendouTabPanel>
						)}
					</For>
				</SendouTabPanels>
			</SendouTabs>
		</div>
	);
}

function SwipeableTabsGainingAPane() {
	const [panes, setPanes] = createSignal<PaneKey[]>(["one", "two", "three"]);

	return (
		<>
			<button type="button" onClick={() => setPanes(["zero", ...panes()])}>
				Add
			</button>
			<SwipeableTabs panes={panes()} />
		</>
	);
}

function SwipeableTabsSelectedElsewhere() {
	const [selectedKey, setSelectedKey] = createSignal<PaneKey>("one");

	return (
		<>
			<button type="button" onClick={() => setSelectedKey("three")}>
				Select three
			</button>
			<SwipeableTabs
				selectedKey={selectedKey()}
				onSelectionChange={setSelectedKey}
			/>
		</>
	);
}

function ResizableSwipeableTabs(props: {
	initialWidth: number;
	defaultSelectedKey?: PaneKey;
}) {
	const [width, setWidth] = createSignal(() => props.initialWidth);

	return (
		<>
			<button type="button" onClick={() => setWidth(300)}>
				Narrow
			</button>
			<div style={{ "margin-inline-start": "50px" }}>
				<SwipeableTabs
					width={width()}
					defaultSelectedKey={props.defaultSelectedKey}
				/>
			</div>
		</>
	);
}

function tab(name: PaneKey) {
	return document.getElementById(`tab-${name}`)!;
}

function pane(name: PaneKey) {
	return document.querySelector<HTMLElement>(`[data-pane="${name}"]`)!;
}

function strip() {
	return pane("one").parentElement!;
}

function isPaneInView(name: PaneKey) {
	return (
		Math.abs(
			pane(name).getBoundingClientRect().left -
				strip().getBoundingClientRect().left,
		) < 1
	);
}

async function waitUntilPaneInView(name: PaneKey) {
	await vi.waitFor(() => {
		expect(isPaneInView(name)).toBe(true);
	}, 3000);
}

function recordSelectedTabs() {
	const selectedTabs: string[] = [];
	const observer = new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			const element = mutation.target as HTMLElement;
			if (element.getAttribute("aria-selected") === "true") {
				selectedTabs.push(element.textContent ?? "");
			}
		}
	});
	for (const element of document.querySelectorAll("[role='tab']")) {
		observer.observe(element, { attributeFilter: ["aria-selected"] });
	}

	return selectedTabs;
}

describe("useSwipeablePanes", () => {
	test("selects the tab of the pane scrolled into view", async () => {
		await render(() => <SwipeableTabs />);

		pane("two").scrollIntoView({ inline: "start", block: "nearest" });

		await expect.element(tab("two")).toHaveAttribute("aria-selected", "true");
	});

	test("scrolls to a tab's pane when it is clicked", async () => {
		await render(() => <SwipeableTabs />);

		await userEvent.click(tab("three"));

		await waitUntilPaneInView("three");
		await expect.element(tab("three")).toHaveAttribute("aria-selected", "true");
	});

	test("keeps the clicked tab selected while scrolling past the panes in between", async () => {
		await render(() => <SwipeableTabs />);
		const selectedTabs = recordSelectedTabs();

		await userEvent.click(tab("three"));
		await waitUntilPaneInView("three");

		expect(new Set(selectedTabs)).toEqual(new Set(["Tab three"]));
	});

	test("hands the tabs back to the scroll position when a swipe interrupts a tab click's scroll", async () => {
		await render(() => <SwipeableTabs />);

		await userEvent.click(tab("three"));
		await vi.waitFor(() => {
			expect(strip().scrollLeft).toBeGreaterThan(0);
		}, 3000);
		strip().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
		strip().scrollTo({ left: 0, behavior: "instant" });

		await expect.element(tab("one")).toHaveAttribute("aria-selected", "true");

		pane("two").scrollIntoView({ inline: "start", block: "nearest" });

		await expect.element(tab("two")).toHaveAttribute("aria-selected", "true");
	});

	test("opens on the selected pane", async () => {
		await render(() => <SwipeableTabs defaultSelectedKey="three" />);

		await expect.element(tab("three")).toHaveAttribute("aria-selected", "true");
		expect(isPaneInView("three")).toBe(true);
	});

	test("stays on the selected pane when a pane is added before it", async () => {
		const screen = await render(() => <SwipeableTabsGainingAPane />);
		await userEvent.click(tab("two"));
		await waitUntilPaneInView("two");

		await userEvent.click(screen.getByRole("button", { name: "Add" }));

		await expect.element(tab("two")).toHaveAttribute("aria-selected", "true");
		await expect.poll(() => isPaneInView("two")).toBe(true);
	});

	test("moves to the pane selected from outside the strip", async () => {
		const screen = await render(() => <SwipeableTabsSelectedElsewhere />);

		await userEvent.click(screen.getByRole("button", { name: "Select three" }));

		await expect.element(tab("three")).toHaveAttribute("aria-selected", "true");
		await expect.poll(() => isPaneInView("three")).toBe(true);
	});

	test("stays on the selected pane when the strip gets narrower", async () => {
		const screen = await render(() => (
			<ResizableSwipeableTabs
				initialWidth={NARROW_WIDTH}
				defaultSelectedKey="three"
			/>
		));

		await userEvent.click(screen.getByRole("button", { name: "Narrow" }));

		await expect.poll(() => isPaneInView("three")).toBe(true);
	});

	test("shows the pane of a tab clicked on a wide screen once the screen narrows", async () => {
		const screen = await render(() => (
			<ResizableSwipeableTabs initialWidth={WIDE_WIDTH} />
		));

		await userEvent.click(tab("two"));
		await userEvent.click(screen.getByRole("button", { name: "Narrow" }));

		await expect.element(tab("two")).toHaveAttribute("aria-selected", "true");
		await expect.poll(() => isPaneInView("two")).toBe(true);
	});

	test("makes the panes out of view inert", async () => {
		await render(() => <SwipeableTabs />);

		expect(pane("one").inert).toBe(false);
		expect(pane("two").inert).toBe(true);
		expect(pane("three").inert).toBe(true);
	});

	test("keeps absolutely positioned bits of the panes from widening the page", async () => {
		await render(() => <SwipeableTabs defaultSelectedKey="three" />);
		const pageWidth = document.documentElement.clientWidth;

		await expect
			.poll(() => document.documentElement.scrollWidth)
			.toBe(pageWidth);
	});

	test("shows only the selected panel on wide screens", async () => {
		const screen = await render(() => <SwipeableTabs width={WIDE_WIDTH} />);

		await expect.element(screen.getByText("Panel one")).toBeVisible();
		await expect.element(screen.getByText("Panel two")).not.toBeVisible();

		await userEvent.click(tab("two"));

		await expect.element(screen.getByText("Panel two")).toBeVisible();
		await expect.element(screen.getByText("Panel one")).not.toBeVisible();
	});

	test("scrolls the page back up to the tabs when swiping to another pane from deep down a pane", async () => {
		const screen = await render(() => <SwipeableTabs paneHeight={3000} />);
		const tabs = screen.getByRole("tablist").element();
		window.scrollTo({ top: 2000, behavior: "instant" });

		strip().scrollTo({ left: strip().scrollWidth, behavior: "instant" });

		await vi.waitFor(() => {
			expect(tabs.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
		}, 3000);
	});

	test("waits for the finger to lift before scrolling the page back up", async () => {
		const screen = await render(() => <SwipeableTabs paneHeight={3000} />);
		const tabs = screen.getByRole("tablist").element();
		window.scrollTo({ top: 2000, behavior: "instant" });

		strip().dispatchEvent(new TouchEvent("touchstart", { bubbles: true }));
		strip().scrollTo({ left: strip().scrollWidth, behavior: "instant" });

		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(window.scrollY).toBe(2000);

		strip().dispatchEvent(new TouchEvent("touchend", { bubbles: true }));

		await vi.waitFor(() => {
			expect(tabs.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
		}, 3000);
	});

	test("leaves the page where it is when swiping to another pane with the tabs still in view", async () => {
		const screen = await render(() => (
			<SwipeableTabs paneHeight={3000} spaceAbove={1000} />
		));
		const tabs = screen.getByRole("tablist").element();
		const stickyHeaderHeight =
			Number.parseFloat(
				getComputedStyle(document.documentElement).scrollPaddingTop,
			) || 0;
		const tabsTop = tabs.getBoundingClientRect().top + window.scrollY;
		const partlyScrolledPastTabs =
			tabsTop - stickyHeaderHeight + tabs.getBoundingClientRect().height / 2;
		window.scrollTo({ top: partlyScrolledPastTabs, behavior: "instant" });

		strip().scrollTo({ left: strip().scrollWidth, behavior: "instant" });

		await vi.waitFor(() => {
			expect(tab("three").getAttribute("aria-selected")).toBe("true");
		});
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(window.scrollY).toBe(partlyScrolledPastTabs);
	});
});

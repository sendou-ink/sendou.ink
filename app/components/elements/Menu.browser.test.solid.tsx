// twin-of: Menu.browser.test.tsx@5eeae61fa19f
import { createSignal, Show } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "~/utils/test-render.solid";
import { SendouContextMenu, SendouMenu, SendouMenuItem } from "./Menu";

function Menu(props: { onThird?: () => void }) {
	return (
		<>
			<SendouMenu trigger={<button type="button">Open</button>}>
				<SendouMenuItem>First</SendouMenuItem>
				<SendouMenuItem isDisabled>Second</SendouMenuItem>
				<SendouMenuItem onAction={props.onThird}>Third</SendouMenuItem>
			</SendouMenu>
			<button type="button">After</button>
		</>
	);
}

/** Opens the menu and waits for it to show and take focus on the next frame. */
async function openMenu(screen: Awaited<ReturnType<typeof render>>) {
	await screen.getByRole("button", { name: "Open" }).click();
	const menu = screen.getByRole("menu");
	await expect.element(menu).toBeVisible();
	await vi.waitFor(() =>
		expect(document.activeElement?.contains(menu.element())).toBe(true),
	);
}

describe("SendouMenu", () => {
	test("ArrowUp right after opening focuses the last item", async () => {
		const screen = await render(() => <Menu />);

		await openMenu(screen);
		await userEvent.keyboard("{ArrowUp}");

		await expect
			.element(screen.getByRole("menuitem", { name: "Third" }))
			.toHaveFocus();
	});

	test("ArrowDown cycles through the enabled items, skipping disabled ones", async () => {
		const screen = await render(() => <Menu />);

		await openMenu(screen);

		await userEvent.keyboard("{ArrowDown}");
		await expect
			.element(screen.getByRole("menuitem", { name: "First" }))
			.toHaveFocus();

		await userEvent.keyboard("{ArrowDown}");
		await expect
			.element(screen.getByRole("menuitem", { name: "Third" }))
			.toHaveFocus();

		await userEvent.keyboard("{ArrowDown}");
		await expect
			.element(screen.getByRole("menuitem", { name: "First" }))
			.toHaveFocus();
	});

	test("Home and End jump to the ends", async () => {
		const screen = await render(() => <Menu />);

		await openMenu(screen);

		await userEvent.keyboard("{End}");
		await expect
			.element(screen.getByRole("menuitem", { name: "Third" }))
			.toHaveFocus();

		await userEvent.keyboard("{Home}");
		await expect
			.element(screen.getByRole("menuitem", { name: "First" }))
			.toHaveFocus();
	});

	test("Escape closes the menu and returns focus to the trigger", async () => {
		const screen = await render(() => <Menu />);

		await openMenu(screen);

		await userEvent.keyboard("{ArrowDown}");
		await userEvent.keyboard("{Escape}");

		await expect.element(screen.getByRole("menu")).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Open" }))
			.toHaveFocus();
	});

	test("tabbing out closes the menu", async () => {
		const screen = await render(() => <Menu />);

		await openMenu(screen);

		await userEvent.keyboard("{Tab}");

		await expect.element(screen.getByRole("menu")).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "After" }))
			.toHaveFocus();
	});

	test("Enter on a focused item runs its action and closes the menu", async () => {
		const onThird = vi.fn();
		const screen = await render(() => <Menu onThird={onThird} />);

		await openMenu(screen);

		await userEvent.keyboard("{End}");
		await userEvent.keyboard("{Enter}");

		expect(onThird).toHaveBeenCalledOnce();
		await expect.element(screen.getByRole("menu")).not.toBeInTheDocument();
	});
});

function ContextMenu(props: { onPick?: () => void; fillerCount?: number }) {
	const [point, setPoint] = createSignal<{ x: number; y: number } | null>(null);

	return (
		<>
			<button type="button" onClick={() => setPoint({ x: 200, y: 150 })}>
				Open
			</button>
			<button type="button">Outside</button>
			<Show when={point()}>
				{(clientPoint) => (
					<SendouContextMenu
						clientPoint={clientPoint()}
						onClose={() => setPoint(null)}
						data-testid="context-menu"
					>
						<SendouMenuItem onAction={props.onPick}>Pick</SendouMenuItem>
						<SendouMenuItem>Other</SendouMenuItem>
						{Array.from({ length: props.fillerCount ?? 0 }, (_, index) => (
							<SendouMenuItem>{`Filler ${index}`}</SendouMenuItem>
						))}
					</SendouContextMenu>
				)}
			</Show>
		</>
	);
}

async function openContextMenu(screen: Awaited<ReturnType<typeof render>>) {
	await screen.getByRole("button", { name: "Open" }).click();
	const menu = screen.getByRole("menu");
	await expect.element(menu).toBeVisible();
	return menu;
}

describe("SendouContextMenu", () => {
	test("opens at the point with focus inside, arrow keys moving through the items", async () => {
		const screen = await render(() => <ContextMenu />);

		const menu = await openContextMenu(screen);

		const rect = menu.element().getBoundingClientRect();
		expect(Math.abs(rect.left - 200)).toBeLessThan(20);
		expect(Math.abs(rect.top - 150)).toBeLessThan(20);
		await userEvent.keyboard("{ArrowDown}");
		await expect
			.element(screen.getByRole("menuitem", { name: "Pick" }))
			.toHaveFocus();
	});

	test("picking an item runs its action and closes the menu", async () => {
		const onPick = vi.fn();
		const screen = await render(() => <ContextMenu onPick={onPick} />);

		await openContextMenu(screen);
		await screen.getByRole("menuitem", { name: "Pick" }).click();

		expect(onPick).toHaveBeenCalledOnce();
		await expect.element(screen.getByRole("menu")).not.toBeInTheDocument();
	});

	test("Escape closes the menu", async () => {
		const screen = await render(() => <ContextMenu />);

		await openContextMenu(screen);
		await userEvent.keyboard("{Escape}");

		await expect.element(screen.getByRole("menu")).not.toBeInTheDocument();
	});

	test("a press outside closes the menu", async () => {
		const screen = await render(() => <ContextMenu />);

		await openContextMenu(screen);
		await screen.getByRole("button", { name: "Outside" }).click();

		await expect.element(screen.getByRole("menu")).not.toBeInTheDocument();
	});

	test("scrolls inside the viewport when its items don't fit", async () => {
		const screen = await render(() => <ContextMenu fillerCount={100} />);

		await openContextMenu(screen);

		const popover = screen.getByTestId("context-menu").element();
		await vi.waitFor(() => {
			const rect = popover.getBoundingClientRect();
			expect(rect.top).toBeGreaterThanOrEqual(0);
			expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
		});
		expect(popover.scrollHeight).toBeGreaterThan(popover.clientHeight);
	});
});

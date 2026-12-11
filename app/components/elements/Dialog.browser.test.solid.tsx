// twin-of: Dialog.browser.test.tsx@458a9d6d730d
import {
	type BeforeLeaveEventArgs,
	useBeforeLeave,
	useLocation,
} from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "~/utils/test-render.solid";
import { SendouDialog } from "./Dialog";

let cleanupFns: Array<() => void> = [];

afterEach(() => {
	for (const cleanup of cleanupFns) {
		cleanup();
	}
	cleanupFns = [];
});

function openDialog() {
	const dialog = document.querySelector("dialog");
	if (!dialog) throw new Error("no dialog rendered");
	return dialog;
}

/** A press on the dialog element, the way one on its backdrop arrives; it starts where it ends unless `pressedAt` says otherwise. */
function clickDialogAt(
	dialog: HTMLDialogElement,
	x: number,
	y: number,
	{ pressedAt = { x, y } }: { pressedAt?: { x: number; y: number } } = {},
) {
	dialog.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			clientX: pressedAt.x,
			clientY: pressedAt.y,
		}),
	);
	dialog.dispatchEvent(
		new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }),
	);
}

describe("SendouDialog", () => {
	test("keeps a backdrop click from reaching the page underneath", async () => {
		const onClose = vi.fn();
		const onBehindClick = vi.fn();
		await render(() => (
			<>
				<button
					type="button"
					onClick={onBehindClick}
					style={{ position: "fixed", top: "0px", left: "0px" }}
				>
					Behind
				</button>
				<SendouDialog heading="Hello" isDismissable onClose={onClose}>
					Content
				</SendouDialog>
			</>
		));
		await expect.element(page.getByText("Content")).toBeVisible();

		// forced past the actionability check, as the backdrop covers the button;
		// the press then lands on the backdrop at the button's spot
		await userEvent.click(page.getByText("Behind"), { force: true });

		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(onBehindClick).not.toHaveBeenCalled();
	});

	test("keeps a dismissable dialog open when a press starts inside its box and ends outside", async () => {
		const onClose = vi.fn();
		await render(() => (
			<SendouDialog heading="Hello" isDismissable onClose={onClose}>
				Content
			</SendouDialog>
		));
		await expect.element(page.getByText("Content")).toBeVisible();

		const dialog = openDialog();
		const rect = dialog.getBoundingClientRect();
		clickDialogAt(dialog, rect.right + 5, rect.bottom + 5, {
			pressedAt: { x: rect.left + 1, y: rect.top + 1 },
		});

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(onClose).not.toHaveBeenCalled();
		expect(dialog.open).toBe(true);
	});

	test("closes a dismissable dialog on a backdrop click", async () => {
		const onClose = vi.fn();
		await render(() => (
			<SendouDialog heading="Hello" isDismissable onClose={onClose}>
				Content
			</SendouDialog>
		));
		await expect.element(page.getByText("Content")).toBeVisible();

		const dialog = openDialog();
		const rect = dialog.getBoundingClientRect();
		clickDialogAt(dialog, rect.right + 5, rect.bottom + 5);

		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(dialog.open).toBe(false);
	});

	test("keeps a dismissable dialog open on a click inside its box", async () => {
		const onClose = vi.fn();
		await render(() => (
			<SendouDialog heading="Hello" isDismissable onClose={onClose}>
				Content
			</SendouDialog>
		));
		await expect.element(page.getByText("Content")).toBeVisible();

		const dialog = openDialog();
		const rect = dialog.getBoundingClientRect();
		clickDialogAt(dialog, rect.left + 1, rect.top + 1);

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(onClose).not.toHaveBeenCalled();
		expect(dialog.open).toBe(true);
	});

	test("trigger opens the dialog and the close button closes it", async () => {
		const screen = await render(() => (
			<SendouDialog
				heading="Hello"
				trigger={<button type="button">Open</button>}
				showCloseButton
			>
				Content
			</SendouDialog>
		));

		await screen.getByRole("button", { name: "Open" }).click();
		await expect.element(screen.getByText("Content")).toBeVisible();

		await screen.getByRole("button", { name: "Close" }).click();
		await expect.element(screen.getByText("Content")).not.toBeVisible();
	});

	test("locks page scrolling while open without moving the page content", async () => {
		const content = document.createElement("div");
		content.style.height = "300vh";
		content.style.width = "100%";
		document.body.appendChild(content);
		cleanupFns.push(() => content.remove());

		const screen = await render(() => (
			<SendouDialog
				heading="Hello"
				trigger={<button type="button">Open</button>}
				showCloseButton
			>
				Content
			</SendouDialog>
		));
		// after the render, whose container shares the body's flex row with the probe
		const widthBefore = content.getBoundingClientRect().width;

		await screen.getByRole("button", { name: "Open" }).click();
		await expect.element(screen.getByText("Content")).toBeVisible();
		await vi.waitFor(() => expect(document.body.style.overflow).toBe("hidden"));
		expect(content.getBoundingClientRect().width).toBe(widthBefore);

		await screen.getByRole("button", { name: "Close" }).click();
		await vi.waitFor(() => expect(document.body.style.overflow).toBe(""));
		expect(document.body.style.paddingRight).toBe("");
		expect(content.getBoundingClientRect().width).toBe(widthBefore);
	});

	test("releases the scroll lock when an open dialog unmounts", async () => {
		const screen = await render(() => (
			<SendouDialog heading="Hello" onClose={() => {}}>
				Content
			</SendouDialog>
		));
		await expect.element(screen.getByText("Content")).toBeVisible();
		await vi.waitFor(() => expect(document.body.style.overflow).toBe("hidden"));

		await screen.unmount();
		await vi.waitFor(() => expect(document.body.style.overflow).toBe(""));
	});

	test("lets tall content take the visible height less the mobile margins", async () => {
		const { innerWidth, innerHeight } = window;
		await page.viewport(375, 667);

		try {
			await render(() => (
				<SendouDialog heading="Hello" onClose={() => {}}>
					<div style={{ height: "2000px" }} />
				</SendouDialog>
			));
			await expect.element(page.getByRole("dialog")).toBeVisible();

			const dialog = openDialog();
			// the open animation scales the box, and the rect includes transforms
			await Promise.all(
				dialog.getAnimations().map((animation) => animation.finished),
			);
			const rect = dialog.getBoundingClientRect();
			const maxHeight = Number.parseFloat(getComputedStyle(dialog).maxHeight);

			expect(maxHeight).toBeGreaterThan(window.innerHeight * 0.9);
			expect(rect.height).toBeCloseTo(maxHeight, 0);
			expect(rect.top).toBeCloseTo((window.innerHeight - rect.height) / 2, 0);
		} finally {
			await page.viewport(innerWidth, innerHeight);
		}
	});

	test("stays open under the dialog of a navigation its close button got blocked by", async () => {
		const screen = await render(() => <BlockedNavigationRoutes />, {
			path: "/new",
		});
		await expect.element(screen.getByText("Form content")).toBeVisible();

		await screen.getByRole("button", { name: "Close" }).click();
		await expect.element(screen.getByText("Leave anyway")).toBeVisible();
		expect(openDialog().open).toBe(true);

		await screen.getByRole("button", { name: "Leave anyway" }).click();
		await expect.element(screen.getByText("Page behind")).toBeVisible();
	});

	test("focuses the dialog itself instead of the close button on open", async () => {
		await render(() => (
			<SendouDialog heading="Hello" onClose={() => {}}>
				<button type="button">Action</button>
			</SendouDialog>
		));
		await expect.element(page.getByText("Action")).toBeVisible();

		expect(document.activeElement).toBe(openDialog());
	});

	test("focuses the dialog itself when opened by its trigger", async () => {
		const screen = await render(() => (
			<SendouDialog
				heading="Hello"
				trigger={<button type="button">Open</button>}
				showCloseButton
			>
				Content
			</SendouDialog>
		));

		await screen.getByRole("button", { name: "Open" }).click();
		await expect.element(screen.getByText("Content")).toBeVisible();

		await vi.waitFor(() => expect(document.activeElement).toBe(openDialog()));
	});
});

function BlockedNavigationRoutes() {
	const location = useLocation();

	return (
		<Show when={location.pathname === "/new"} fallback="Page behind">
			<SendouDialog heading="Form" onCloseTo="/">
				Form content
			</SendouDialog>
			<BlockingGuard />
		</Show>
	);
}

function BlockingGuard() {
	const [blocked, setBlocked] = createSignal<BeforeLeaveEventArgs | null>(null);
	useBeforeLeave((event) => {
		event.preventDefault();
		setBlocked(() => event);
	});

	return (
		<Show when={blocked()}>
			{(navigation) => (
				<SendouDialog heading="Unsaved" onClose={() => setBlocked(null)}>
					<button type="button" onClick={() => navigation().retry(true)}>
						Leave anyway
					</button>
				</SendouDialog>
			)}
		</Show>
	);
}

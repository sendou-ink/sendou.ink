import { query } from "@solidjs/router";
import { createMemo, type ParentProps } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import {
	type LazyRouteModule,
	page as pageRoute,
} from "~/modules/page-routes/page";
import { render, renderRoutes } from "~/utils/test-render";
import { PRESENCE_CHOICE_ROUTE } from "~/utils/urls";
import { MobileNav } from "./MobileNav";

let cleanupFns: Array<() => void> = [];
let routeCount = 0;

beforeEach(async () => {
	await page.viewport(375, 667);
});

afterEach(() => {
	vi.restoreAllMocks();
	for (const cleanup of cleanupFns) {
		cleanup();
	}
	cleanupFns = [];
});

describe("MobileNav", () => {
	test("does not cover the consent dialog's buttons", async () => {
		await render(() => <MobileNav sidebarData={undefined} />);
		const bar = mobileNav();
		await vi.waitFor(() => expect(bar.matches(":popover-open")).toBe(true));

		const consentButton = renderConsentDialogStandIn();

		expect(topmostElementAt(consentButton)).toBe(consentButton);
	});

	test("a panel keeps covering the whole page under an open keyboard, its content starting where the visible part does", async () => {
		await render(() => <MobileNav sidebarData={undefined} />);

		await page.getByRole("button", { name: "Menu" }).click();
		const panel = page.getByRole("dialog", { name: "Menu" });
		await expect.element(panel).toBeVisible();
		simulateOpenKeyboard({ offsetTop: 200, height: 300 });

		const panelRect = panel.element().getBoundingClientRect();
		expect(panelRect.top).toBe(0);
		expect(panelRect.bottom).toBe(window.innerHeight);
		expect(panel.element().firstElementChild!.getBoundingClientRect().top).toBe(
			200,
		);
	});

	test("scrolling a panel doesn't scroll the page behind it, even where the browser ignores the scroll lock", async () => {
		const pageContent = document.createElement("div");
		pageContent.style.height = "300vh";
		document.body.append(pageContent);
		cleanupFns.push(() => {
			pageContent.remove();
			window.scrollTo(0, 0);
		});
		await render(() => <MobileNav sidebarData={undefined} />);

		await page.getByRole("button", { name: "Menu" }).click();
		const panel = page.getByRole("dialog", { name: "Menu" });
		await expect.element(panel).toBeVisible();
		// as with the iOS keyboard open
		document.body.style.overflow = "";

		await userEvent.wheel(panel, { delta: { y: 4_000 } });
		await userEvent.wheel(panel, { delta: { y: 4_000 } });
		await new Promise((resolve) => setTimeout(resolve, 100));

		expect(window.scrollY).toBe(0);
	});

	test("the chat panel focuses a tapped text field itself, so iOS doesn't scroll the page", async () => {
		await render(() => <MobileNav sidebarData={undefined} />, {
			user: { id: 1, username: "Sendou", roles: [] } as unknown as LoggedInUser,
		});

		await page.getByRole("button", { name: "Chat" }).click();
		const panel = page.getByRole("dialog", { name: "Chat" });
		await expect.element(panel).toBeVisible();

		const input = document.createElement("input");
		panel.element().append(input);
		const touchEnd = new Event("touchend", { bubbles: true, cancelable: true });
		input.dispatchEvent(touchEnd);

		expect(touchEnd.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(input);
	});

	test("the You panel shows the own status on the avatar and saves a picked one", async () => {
		const fetchSpy = vi
			.spyOn(window, "fetch")
			.mockResolvedValue(new Response(null, { status: 200 }));
		await render(() => <MobileNav sidebarData={undefined} />, {
			user: {
				id: 1,
				username: "Sendou",
				roles: [],
				presenceChoice: "ONLINE",
			} as unknown as LoggedInUser,
		});

		await page.getByRole("button", { name: "You" }).click();
		const panel = page.getByRole("dialog", { name: "You" });
		await expect
			.element(panel.getByRole("img", { name: "Online" }))
			.toBeVisible();
		await expect
			.element(panel.getByRole("radio", { name: "Online" }))
			.toBeChecked();

		await panel.getByTestId("presence-choice-FREE_TO_PLAY").click();

		await expect
			.element(panel.getByRole("radio", { name: "Free to play" }))
			.toBeChecked();
		await expect
			.element(panel.getByRole("img", { name: "Free to play" }))
			.toBeVisible();
		expect(fetchSpy).toHaveBeenCalledWith(
			PRESENCE_CHOICE_ROUTE,
			expect.objectContaining({
				body: JSON.stringify({ choice: "FREE_TO_PLAY" }),
			}),
		);
	});

	test("a picked page's item shows a spinner and the menu closes once the page is shown", async () => {
		const suffix = ++routeCount;
		const { promise: buildsLoaded, resolve: finishLoadingBuilds } =
			Promise.withResolvers<string>();
		const buildsQuery = query(
			() => buildsLoaded,
			`mobile-nav-builds-${suffix}`,
		);
		function BuildsPage() {
			const title = createMemo(() => buildsQuery());

			return <p>{title()}</p>;
		}
		await renderRoutes([
			{
				path: "/",
				component: (props: ParentProps) => (
					<>
						<MobileNav sidebarData={undefined} />
						{props.children}
					</>
				),
				children: [
					{ path: "/" },
					pageRoute({
						id: `mobile-nav-builds-${suffix}`,
						path: "/builds",
						pattern: "/builds",
						module: routeModule(BuildsPage),
						component: BuildsPage,
					}),
				],
			},
		]);

		await page.getByRole("button", { name: "Menu" }).click();
		const panel = page.getByRole("dialog", { name: "Menu" });
		const buildsLink = panel.getByRole("link", { name: "Builds" });
		await buildsLink.click();

		await expect.element(buildsLink).toHaveAttribute("aria-busy", "true");
		await expect.element(panel).toBeVisible();

		finishLoadingBuilds("Builds page");

		await expect.element(page.getByText("Builds page")).toBeVisible();
		await expect.element(panel).not.toBeInTheDocument();
		expect(document.querySelector("[aria-busy]")).toBeNull();
	});
});

function routeModule(component: () => unknown): LazyRouteModule {
	const module = { default: component } as Awaited<ReturnType<LazyRouteModule>>;

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}

function simulateOpenKeyboard({
	offsetTop,
	height,
}: {
	offsetTop: number;
	height: number;
}) {
	const root = document.documentElement;
	root.setAttribute("data-keyboard-open", "");
	root.style.setProperty("--visual-viewport-offset-top", `${offsetTop}px`);
	root.style.setProperty("--visual-viewport-height", `${height}px`);

	cleanupFns.push(() => {
		root.removeAttribute("data-keyboard-open");
		root.style.removeProperty("--visual-viewport-offset-top");
		root.style.removeProperty("--visual-viewport-height");
	});
}

function mobileNav() {
	const bar = document.getElementById("mobile-nav");
	if (!bar) throw new Error("no mobile nav rendered");
	return bar;
}

/**
 * Stands in for the consent dialog: a full screen box of the consent platform's
 * own making, holding the buttons at its bottom edge, right where the bar is.
 */
function renderConsentDialogStandIn() {
	const sheet = document.createElement("style");
	sheet.textContent = `.qc-cmp-cleanslate.qc-cmp-cleanslate {
		position: fixed;
		inset: 0;
		height: 100%;
		z-index: 2147483647;
		display: flex;
		align-items: flex-end;
	}`;
	document.head.append(sheet);

	const container = document.createElement("div");
	container.id = "qc-cmp2-container";
	container.innerHTML =
		'<div class="qc-cmp2-main"><div class="qc-cmp-cleanslate">' +
		'<button type="button" style="width: 100%; height: 40px">Agree</button>' +
		"</div></div>";
	document.body.prepend(container);

	cleanupFns.push(() => {
		container.remove();
		sheet.remove();
	});

	const button = container.querySelector("button");
	if (!button) throw new Error("no stand-in button rendered");

	return button;
}

function topmostElementAt(element: HTMLElement) {
	const rect = element.getBoundingClientRect();

	return document.elementFromPoint(
		rect.left + rect.width / 2,
		rect.top + rect.height / 2,
	);
}

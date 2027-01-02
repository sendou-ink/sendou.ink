import { query } from "@solidjs/router";
import { createMemo, type ParentProps } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { ChatProvider } from "~/features/chat/ChatProvider";
import type { ChatRoomListItem } from "~/features/chat/chat-types";
import {
	type LazyRouteModule,
	page as pageRoute,
} from "~/modules/page-routes/page";
import { render, renderRoutes } from "~/utils/test-render";
import { PRESENCE_CHOICE_ROUTE } from "~/utils/urls";
import { MobileNav } from "./MobileNav";

const MENTIONED_ROOM_ID = 5;
const MENTION_URL = `/match?chat=${MENTIONED_ROOM_ID}`;
const MENTIONED_USER = {
	id: 1,
	username: "Sendou",
	roles: [],
} as unknown as LoggedInUser;

vi.mock("~/features/events/events-hooks", () => ({
	useEventsConnection: () => {},
	useEventsReadyState: () => () => "CONNECTED",
	useEventsConnected: () => () => true,
	useServerEventListener: () => {},
	useEventsTopic: () => {},
	useEventStreamCatchUp: () => {},
}));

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

	test("every panel is as tall as the others and leaves the top of the page visible", async () => {
		await render(() => <MobileNav sidebarData={undefined} />, {
			user: { id: 1, username: "Sendou", roles: [] } as unknown as LoggedInUser,
		});

		const heights: number[] = [];
		for (const tab of ["Menu", "Friends", "Events", "Chat", "You"]) {
			await page.getByRole("button", { name: tab, exact: true }).click();
			await vi.waitFor(() => expect(openPanels()).toHaveLength(1));
			const { top, height } =
				openPanels()[0].lastElementChild!.getBoundingClientRect();
			expect(top).toBeGreaterThan(0);
			heights.push(height);
		}

		expect(new Set(heights).size).toBe(1);
	});

	test("the page behind fades into its blur when a panel opens, but not when switching to another panel", async () => {
		await render(() => <MobileNav sidebarData={undefined} />, {
			user: { id: 1, username: "Sendou", roles: [] } as unknown as LoggedInUser,
		});
		const openTab = async (name: string) => {
			await page.getByRole("button", { name, exact: true }).click();
			await expect
				.element(page.getByRole("dialog", { name, exact: true }))
				.toBeVisible();
			await vi.waitFor(() => expect(openPanels()).toHaveLength(1));
		};

		await openTab("Menu");
		expect(openPanelAnimations()).toEqual({
			backdrop: "300ms",
			panel: "none",
		});

		await openTab("Friends");
		expect(openPanelAnimations()).toEqual({ backdrop: "none", panel: "none" });

		await page.getByRole("button", { name: "Friends", exact: true }).click();
		await vi.waitFor(() => expect(openPanels()).toHaveLength(0));
		await openTab("Friends");
		expect(openPanelAnimations()).toEqual({
			backdrop: "300ms",
			panel: "none",
		});
	});

	test("a tap above a panel closes it without reaching the page under it", async () => {
		const onPageClick = vi.fn();
		const pageButton = document.createElement("button");
		pageButton.style.cssText = "position: fixed; inset: 0 0 auto; height: 40px";
		pageButton.addEventListener("click", onPageClick);
		document.body.append(pageButton);
		cleanupFns.push(() => pageButton.remove());
		await render(() => <MobileNav sidebarData={undefined} />);

		await page.getByRole("button", { name: "Menu" }).click();
		await expect
			.element(page.getByRole("dialog", { name: "Menu" }))
			.toBeVisible();
		// a real press at the button's spot, which the panel covers
		await userEvent.click(pageButton, { force: true });

		await vi.waitFor(() => expect(openPanels()).toHaveLength(0));
		expect(onPageClick).not.toHaveBeenCalled();
	});

	test("the chat panel covers the whole page under an open keyboard, its content starting where the visible part does", async () => {
		await render(() => <MobileNav sidebarData={undefined} />, {
			user: { id: 1, username: "Sendou", roles: [] } as unknown as LoggedInUser,
		});

		await page.getByRole("button", { name: "Chat" }).click();
		const panel = page.getByRole("dialog", { name: "Chat" });
		await expect.element(panel).toBeVisible();
		simulateOpenKeyboard({ offsetTop: 200, height: 300 });

		const panelRect = panel.element().getBoundingClientRect();
		expect(panelRect.top).toBe(0);
		expect(panelRect.bottom).toBe(window.innerHeight);
		expect(panel.element().lastElementChild!.getBoundingClientRect().top).toBe(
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

	test.each([
		{
			why: "a document load",
			isClientNavigation: false,
			isListed: true,
			isYouPanelOpen: false,
		},
		{
			why: "a link in the app",
			isClientNavigation: true,
			isListed: true,
			isYouPanelOpen: false,
		},
		{
			why: "a link in the You panel, the page behind staying blurred",
			isClientNavigation: true,
			isListed: true,
			isYouPanelOpen: true,
		},
		{
			why: "a link in the app to a room only its page surfaces",
			isClientNavigation: true,
			isListed: false,
			isYouPanelOpen: false,
		},
	])(
		"opens the chat room of the URL after $why",
		async ({ isClientNavigation, isListed, isYouPanelOpen }) => {
			mockChatRequests();
			const initialUrl = window.location.href;
			cleanupFns.push(() => window.history.replaceState(null, "", initialUrl));
			window.history.replaceState(
				null,
				"",
				isClientNavigation ? "/" : MENTION_URL,
			);
			const room = chatRoomListItem(MENTIONED_ROOM_ID);

			await renderRoutes(
				[
					{
						path: "/",
						component: (props: ParentProps) => (
							<ChatProvider
								user={MENTIONED_USER}
								roomList={isListed ? [room] : []}
							>
								<MobileNav sidebarData={undefined} />
								{props.children}
							</ChatProvider>
						),
						children: [
							{
								path: "/",
								component: () => <a href={MENTION_URL}>Mention</a>,
							},
							pageRoute({
								id: `mobile-nav-mention-${++routeCount}`,
								path: "/match",
								pattern: "/match",
								module: routeModule(MatchPage),
								component: MatchPage,
								chatRooms: async () =>
									isListed ? [] : [{ room, messages: [], autoOpen: false }],
							}),
						],
					},
				],
				{ history: "browser", user: MENTIONED_USER },
			);
			if (isYouPanelOpen) {
				await page.getByRole("button", { name: "You", exact: true }).click();
				await expect
					.element(page.getByRole("dialog", { name: "You" }))
					.toBeVisible();
			}
			if (isClientNavigation) {
				// a scripted click, as an open panel covers the link
				document
					.querySelector<HTMLAnchorElement>(`a[href="${MENTION_URL}"]`)!
					.click();
			}

			await expect.element(page.getByText("Match page")).toBeVisible();
			await vi.waitFor(() => expect(window.location.search).toBe(""));
			// the panel closing again would do so right after the navigation
			await new Promise((resolve) => setTimeout(resolve, 100));
			await expect
				.element(page.getByRole("dialog", { name: "Chat" }))
				.toBeVisible();
			await expect.element(page.getByRole("log")).toBeInTheDocument();
			expect(openPanelAnimations().backdrop).toBe(
				isYouPanelOpen ? "none" : "300ms",
			);
		},
	);

	test("the menu closes on a press of the link to the page already open", async () => {
		const testPageUrl = window.location.href;
		cleanupFns.push(() => window.history.replaceState(null, "", testPageUrl));
		window.history.replaceState(null, "", "/builds");
		await renderRoutes(
			[
				{
					path: "/builds",
					component: () => <MobileNav sidebarData={undefined} />,
				},
			],
			{ history: "browser" },
		);

		await page.getByRole("button", { name: "Menu" }).click();
		const panel = page.getByRole("dialog", { name: "Menu" });
		await panel.getByRole("link", { name: "Builds" }).click();

		await expect.element(panel).not.toBeInTheDocument();
	});
});

function MatchPage() {
	return <p>Match page</p>;
}

function mockChatRequests() {
	vi.spyOn(window, "fetch").mockImplementation(
		async () => new Response(JSON.stringify({ messages: [], rooms: [] })),
	);
}

function chatRoomListItem(roomId: number): ChatRoomListItem {
	return {
		id: roomId,
		type: "SQ_GROUP",
		titleParams: {},
		url: "/match",
		imageUrl: null,
		participantUserIds: [MENTIONED_USER.id],
		participants: [],
		noteSentimentByUserId: {},
		labelByUserId: {},
		expiresAt: Temporal.Now.instant().add({ hours: 1 }),
		inactive: false,
		canPost: true,
		unreadCount: 0,
		latestMessageId: null,
		latestMessageAt: null,
		voiceJoinable: false,
	};
}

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

function openPanels() {
	return mobileNav().querySelectorAll('[role="dialog"]:popover-open');
}

function openPanelAnimations() {
	const panel = openPanels()[0];
	const animationOf = ({
		animationName,
		animationDuration,
	}: CSSStyleDeclaration) =>
		animationName === "none"
			? "none"
			: `${Number.parseFloat(animationDuration) * 1000}ms`;

	return {
		backdrop: animationOf(getComputedStyle(panel, "::backdrop")),
		panel: animationOf(getComputedStyle(panel.lastElementChild!)),
	};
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

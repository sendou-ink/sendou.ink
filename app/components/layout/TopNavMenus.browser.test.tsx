import { query } from "@solidjs/router";
import { createMemo, createSignal, type ParentProps } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import {
	type LazyRouteModule,
	page as pageRoute,
} from "~/modules/page-routes/page";
import { render, renderRoutes } from "~/utils/test-render";
import type * as NavShortcuts from "./NavShortcuts";
import { TopNavMenus } from "./TopNavMenus";

const TEST_USER = {
	id: 1,
	username: "Tester",
	discordId: "79237403620945920",
	customUrl: null,
	discordAvatar: null,
	roles: [],
} as unknown as LoggedInUser;

const TEAM = {
	key: "team-1",
	name: "Team Olive",
	url: "/t/team-olive",
	logoUrl: null,
} as const;

const ORGANIZATION = {
	key: "org-1",
	name: "Kraken Org",
	url: "/org/kraken-org",
	logoUrl: null,
} as const;

const viewportBefore = { width: window.innerWidth, height: window.innerHeight };
let routeCount = 0;

// the top nav is the desktop navigation, shown from the tablet breakpoint up
beforeEach(async () => {
	await page.viewport(1280, 720);
});

afterEach(async () => {
	await page.viewport(viewportBefore.width, viewportBefore.height);
});

/** The top nav with a Builds page whose query waits until `finishLoadingBuilds` is called. */
async function renderWithHeldBackBuilds() {
	const suffix = ++routeCount;
	const { promise: buildsLoaded, resolve: finishLoadingBuilds } =
		Promise.withResolvers<Response | string>();
	const buildsQuery = query(() => buildsLoaded, `top-nav-builds-${suffix}`);
	function BuildsPage() {
		const title = createMemo(() => buildsQuery());

		return <p>{title() as string}</p>;
	}
	const screen = await renderRoutes([
		{
			path: "/",
			component: (props: ParentProps) => (
				<>
					<TopNavMenus />
					{props.children}
				</>
			),
			children: [
				{ path: "/" },
				pageRoute({
					id: `top-nav-builds-${suffix}`,
					path: "/builds",
					pattern: "/builds",
					module: routeModule(BuildsPage),
					component: BuildsPage,
				}),
			],
		},
	]);

	return { screen, finishLoadingBuilds };
}

function routeModule(component: () => unknown): LazyRouteModule {
	const module = { default: component } as Awaited<ReturnType<LazyRouteModule>>;

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}

async function openMenuAndClickBuilds(
	screen: Awaited<ReturnType<typeof render>>,
) {
	await screen.getByRole("button", { name: "Menu" }).click();
	await screen
		.getByRole("dialog")
		.getByRole("link", { name: "Builds" })
		.click();
}

function menuLink(href: string) {
	return document.querySelector<HTMLAnchorElement>(
		`[data-testid='top-nav'] [popover] a[href="${href}"]`,
	);
}

function userWithQuickAccess(quickAccess: NavShortcuts.Key[]): LoggedInUser {
	return { ...TEST_USER, preferences: { quickAccess } };
}

function quickAccessLinks() {
	return [
		...document.querySelectorAll<HTMLAnchorElement>(
			"[data-testid='top-nav-quick-access'] a",
		),
	];
}

describe("TopNavMenus", () => {
	test("the Menu opens with every group's pages", async () => {
		const screen = await render(() => <TopNavMenus />);

		await screen.getByRole("button", { name: "Menu" }).click();

		await vi.waitFor(() => {
			const open = document.querySelector("[popover]:popover-open");
			expect(open?.querySelector('a[href="/q"]')).not.toBeNull();
			expect(open?.querySelector('a[href="/analyzer"]')).not.toBeNull();
			expect(open?.querySelector('a[href="/builds"]')).not.toBeNull();
		});
	});

	test("logged in, the Menu ends with a You group of the user's profile, teams and organizations", async () => {
		const screen = await render(
			() => <TopNavMenus memberships={[TEAM, ORGANIZATION]} />,
			{ user: TEST_USER },
		);

		await screen.getByRole("button", { name: "Menu" }).click();

		await vi.waitFor(() => {
			const open = document.querySelector("[popover]:popover-open");
			const groups = open?.querySelectorAll("section") ?? [];
			expect(groups).toHaveLength(5);
			expect(groups[4].querySelector("h2")?.textContent).toBe("You");
			const links = [...groups[4].querySelectorAll("a")];
			expect(links.map((link) => link.textContent)).toEqual([
				"Tester",
				"Team Olive",
				"Kraken Org",
			]);
			expect(links[1].getAttribute("href")).toBe("/t/team-olive");
			expect(links[2].getAttribute("href")).toBe("/org/kraken-org");
		});
	});

	test("logged out, the Menu has no You group", async () => {
		const screen = await render(() => <TopNavMenus />);

		await screen.getByRole("button", { name: "Menu" }).click();

		await vi.waitFor(() => {
			const open = document.querySelector("[popover]:popover-open");
			expect(open?.querySelectorAll("section")).toHaveLength(4);
		});
	});

	test("a picked page's item shows a spinner and the menu closes once the page is shown", async () => {
		const { screen, finishLoadingBuilds } = await renderWithHeldBackBuilds();
		await openMenuAndClickBuilds(screen);

		await vi.waitFor(() => {
			expect(menuLink("/builds")?.getAttribute("aria-busy")).toBe("true");
		});

		finishLoadingBuilds("Builds page");

		await expect.element(screen.getByText("Builds page")).toBeVisible();
		await vi.waitFor(() => {
			expect(document.querySelector("[popover]:popover-open")).toBeNull();
			expect(document.querySelector("[aria-busy]")).toBeNull();
		});
	});

	test("closing the menu while the picked page loads clears its spinner", async () => {
		const { screen } = await renderWithHeldBackBuilds();
		await openMenuAndClickBuilds(screen);
		await vi.waitFor(() => {
			expect(menuLink("/builds")?.getAttribute("aria-busy")).toBe("true");
		});

		await userEvent.keyboard("{Escape}");

		await vi.waitFor(() => {
			expect(document.querySelector("[popover]:popover-open")).toBeNull();
			expect(document.querySelector("[aria-busy]")).toBeNull();
		});
	});

	test("a picked page that redirects back clears the spinner", async () => {
		const { screen, finishLoadingBuilds } = await renderWithHeldBackBuilds();
		await openMenuAndClickBuilds(screen);
		await vi.waitFor(() => {
			expect(menuLink("/builds")?.getAttribute("aria-busy")).toBe("true");
		});

		finishLoadingBuilds(
			new Response(null, { status: 302, headers: { Location: "/" } }),
		);

		await vi.waitFor(() => {
			expect(document.querySelector("[aria-busy]")).toBeNull();
			expect(document.querySelector("[popover]:popover-open")).toBeNull();
		});
		expect(screen.getByText("Builds page").query()).toBeNull();
	});

	test("a modifier click, opening the page in a new tab, shows no spinner", async () => {
		const { screen } = await renderWithHeldBackBuilds();
		await screen.getByRole("button", { name: "Menu" }).click();
		await vi.waitFor(() => {
			expect(document.querySelector("[popover]:popover-open")).not.toBeNull();
		});
		const preventNewTab = (event: MouseEvent) => event.preventDefault();
		window.addEventListener("click", preventNewTab);

		menuLink("/builds")?.dispatchEvent(
			new MouseEvent("click", {
				bubbles: true,
				cancelable: true,
				ctrlKey: true,
			}),
		);

		await new Promise((resolve) => setTimeout(resolve, 100));
		window.removeEventListener("click", preventNewTab);
		expect(document.querySelector("[aria-busy]")).toBeNull();
	});

	test("after a page is picked from the hover preview, the preview stays hidden under the pointer", async () => {
		const { screen, finishLoadingBuilds } = await renderWithHeldBackBuilds();
		const popover = () =>
			document.querySelector<HTMLElement>("[data-testid='top-nav'] [popover]");

		await screen.getByRole("button", { name: "Menu" }).hover();
		await vi.waitFor(() => {
			expect(getComputedStyle(popover()!).display).not.toBe("none");
		});

		await screen.getByRole("link", { name: "Builds" }).first().click();
		finishLoadingBuilds("Builds page");
		await expect.element(screen.getByText("Builds page")).toBeVisible();

		await vi.waitFor(() => {
			expect(popover()?.matches(":popover-open")).toBe(false);
			expect(getComputedStyle(popover()!).display).toBe("none");
		});
	});

	test("with the hover preview disabled, hovering Menu shows nothing but clicking still opens it", async () => {
		const screen = await render(() => <TopNavMenus hoverPreviewDisabled />);
		const popover = () =>
			document.querySelector<HTMLElement>("[data-testid='top-nav'] [popover]");

		await screen.getByRole("button", { name: "Menu" }).hover();
		expect(getComputedStyle(popover()!).display).toBe("none");

		await screen.getByRole("button", { name: "Menu" }).click();
		await expect
			.element(screen.getByRole("dialog").getByRole("link", { name: "Builds" }))
			.toBeVisible();
	});

	test("the quick access icon of a section stays highlighted on the pages below it", async () => {
		const screen = await renderRoutes([
			{
				path: "/",
				component: (props: ParentProps) => (
					<>
						<TopNavMenus />
						{props.children}
					</>
				),
				children: [
					{ path: "/" },
					{
						path: "/builds",
						component: () => <a href="/builds/splattershot">Splattershot</a>,
					},
					{ path: "/builds/splattershot", component: () => <p>Weapon page</p> },
				],
			},
		]);
		const buildsIcon = () =>
			quickAccessLinks().find((link) => link.pathname === "/builds")!;
		const background = () => getComputedStyle(buildsIcon()).backgroundColor;
		const idleBackground = background();

		buildsIcon().click();
		const weaponLink = screen.getByRole("link", { name: "Splattershot" });
		await expect.element(weaponLink).toBeInTheDocument();
		(weaponLink.element() as HTMLAnchorElement).click();
		await expect.element(screen.getByText("Weapon page")).toBeVisible();

		await vi.waitFor(() => {
			expect(background()).not.toBe(idleBackground);
			expect(buildsIcon().getAnimations()).toHaveLength(0);
		});
	});

	test("the quick access icons are the ones the user picked, in their order", async () => {
		await render(() => <TopNavMenus memberships={[TEAM, ORGANIZATION]} />, {
			user: userWithQuickAccess(["org-1", "plans", "profile", "team-2"]),
		});

		expect(
			quickAccessLinks().map((link) => [link.pathname, link.title]),
		).toEqual([
			["/org/kraken-org", "Kraken Org"],
			["/plans", "Planner"],
			["/u/1", "Tester"],
		]);
	});

	test("with every quick access icon removed, only the Menu is left", async () => {
		const screen = await render(() => <TopNavMenus />, {
			user: userWithQuickAccess([]),
		});

		await expect
			.element(screen.getByRole("button", { name: "Menu" }))
			.toBeVisible();
		expect(quickAccessLinks()).toHaveLength(0);
	});

	test("quick access icons that don't fit are taken out of the tab order", async () => {
		await render(() => (
			<div style={{ display: "flex", width: "300px" }}>
				<TopNavMenus />
			</div>
		));

		await vi.waitFor(() => {
			const links = quickAccessLinks();
			const cutOff = links.filter((link) => link.tabIndex === -1);
			expect(cutOff.length).toBeGreaterThan(0);
			expect(cutOff.length).toBeLessThan(links.length);
			expect(links[0].tabIndex).toBe(0);
			for (const link of cutOff) {
				expect(link.getAttribute("aria-hidden")).toBe("true");
			}
		});
	});

	test("the icons that don't fit are measured again when more are added", async () => {
		const teams = Array.from({ length: 15 }, (_, i) => ({
			...TEAM,
			key: `team-${i + 1}` as const,
			url: `/t/team-${i + 1}`,
		}));
		const [memberships, setMemberships] = createSignal(teams.slice(0, 2));
		await render(
			() => (
				<div style={{ display: "flex", width: "300px" }}>
					<TopNavMenus memberships={memberships()} />
				</div>
			),
			{ user: userWithQuickAccess(teams.map((team) => team.key)) },
		);
		const isOnFirstLine = (link: HTMLAnchorElement) =>
			link.offsetTop === quickAccessLinks()[0].offsetTop;
		await nextFrame();
		await nextFrame();
		expect(quickAccessLinks().map((link) => link.tabIndex)).toEqual([0, 0]);

		setMemberships(teams);

		await vi.waitFor(() => {
			const links = quickAccessLinks();
			expect(links).toHaveLength(teams.length);
			const fittingCount = links.filter(isOnFirstLine).length;
			expect(fittingCount).toBeGreaterThan(2);
			expect(fittingCount).toBeLessThan(links.length);
			for (const link of links) {
				expect(link.tabIndex).toBe(isOnFirstLine(link) ? 0 : -1);
				expect(link.getAttribute("aria-hidden")).toBe(
					isOnFirstLine(link) ? null : "true",
				);
			}
		});
	});
});

function nextFrame() {
	return new Promise((resolve) => requestAnimationFrame(resolve));
}

import { query, useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createMemo, Loading } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { renderRoutes } from "~/utils/test-render";
import { useReloadOnSameUrlLink } from "./useReloadOnSameUrlLink";

const testPageUrl = window.location.href;

let reads = 0;
let testNumber = 0;
let answerGate: Promise<void> | undefined;
const pageData = query(async (_testNumber: number) => {
	reads++;
	await answerGate;

	return reads;
}, "sameUrlLinkTestPageData");

describe("useReloadOnSameUrlLink", () => {
	beforeEach(() => {
		reads = 0;
		answerGate = undefined;
		testNumber++;
		window.history.replaceState(null, "", "/page");
	});

	afterEach(() => {
		window.history.replaceState(null, "", testPageUrl);
	});

	const renderPage = async () => {
		const screen = await renderRoutes(
			[
				{
					path: "/",
					component: (props: { children?: JSX.Element }) => {
						const isReloading = useReloadOnSameUrlLink();

						return (
							<>
								{props.children}
								{isReloading() ? <p>Reloading</p> : null}
							</>
						);
					},
					children: [{ path: "/page", component: Page }],
				},
			],
			{ history: "browser" },
		);
		await expect.element(screen.getByText("Read 1")).toBeInTheDocument();
		window.scrollTo(0, 300);
		await vi.waitFor(() => expect(window.scrollY).toBe(300));

		return screen;
	};

	test.each([
		{ why: "a link", name: "Same page", scrollY: 0 },
		{ why: "a noscroll link", name: "Same page, noscroll", scrollY: 300 },
	])(
		"$why to the open page reads its data again",
		async ({ name, scrollY }) => {
			const screen = await renderPage();

			await screen.getByRole("link", { name, exact: true }).click();

			await expect.element(screen.getByText("Read 2")).toBeInTheDocument();
			expect(window.scrollY).toBe(scrollY);
		},
	);

	test("tells the data is loading until it has landed", async () => {
		const screen = await renderPage();
		const answer = Promise.withResolvers<void>();
		answerGate = answer.promise;

		await screen.getByRole("link", { name: "Same page", exact: true }).click();
		await expect.element(screen.getByText("Reloading")).toBeInTheDocument();
		await expect.element(screen.getByText("Read 1")).toBeInTheDocument();

		answer.resolve();
		await expect.element(screen.getByText("Read 2")).toBeInTheDocument();
		await expect.element(screen.getByText("Reloading")).not.toBeInTheDocument();
	});

	test.each([
		{ why: "a replacing navigation", role: "button", name: "Replace" },
		{ why: "a link with other search params", role: "link", name: "Next" },
	] as const)("$why reads nothing again", async ({ role, name }) => {
		const screen = await renderPage();

		await screen.getByRole(role, { name }).click();
		await new Promise((resolve) => setTimeout(resolve, 100));

		expect(reads).toBe(1);
	});
});

function Page() {
	const data = createMemo(() => pageData(testNumber));
	const navigate = useNavigate();

	return (
		<div style={{ height: "5000px" }}>
			<nav style={{ position: "fixed" }}>
				<a href="/page">Same page</a>
				<a href="/page" noscroll>
					Same page, noscroll
				</a>
				<a href="/page?page=2">Next</a>
				<button
					type="button"
					onClick={() => navigate("/page", { replace: true })}
				>
					Replace
				</button>
			</nav>
			<Loading>Read {data()}</Loading>
		</div>
	);
}

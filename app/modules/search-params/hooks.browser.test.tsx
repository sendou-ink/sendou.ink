import { type Navigator, query, useNavigate } from "@solidjs/router";
import { createMemo } from "solid-js";
import * as v from "valibot";
import { afterEach, describe, expect, test, vi } from "vitest";
import { isDeepEqual } from "~/utils/deep-equal";
import { renderRoutes } from "~/utils/test-render";
import {
	useLocationSearchParams,
	useSearchParam,
	useSearchParamsStore,
	useSearchParamsTyped,
} from "./hooks";
import * as SearchParams from "./search-params";
import { SP } from "./search-params";

const definition = SearchParams.define({
	page: SP.param(v.pipe(v.number(), v.integer(), v.minValue(1)), {
		default: 1,
	}),
	filters: SP.json(v.object({ q: v.string() }), {
		default: { q: "" },
		resets: ["page"],
	}),
	view: SP.param(v.picklist(["list", "grid"]), {
		default: "list",
	}),
	other: SP.param(v.number(), { default: 0 }),
	tag: SP.param(v.nullable(v.string())),
});

let queryCalls = 0;
let viewRenders = 0;
let queryGate: Promise<void> | null = null;
let testCount = 0;
let navigate: Navigator;

/** The page's data, keyed on every param but `view` and `other`. */
const testQuery = query(async (_key: unknown) => {
	queryCalls++;
	await queryGate;
	return "loaded";
}, "search-params-test");

function TestComponent() {
	const [params, setParams] = useSearchParamsTyped(definition);
	navigate = useNavigate();
	const locationParams = useLocationSearchParams(definition);
	const queryKey = createMemo(
		() => {
			const { page, filters, tag } = locationParams();

			// the test's own cache entries
			return { page, filters, tag, test: testCount };
		},
		{ equals: isDeepEqual },
	);
	const data = createMemo(() => testQuery(queryKey()));

	return (
		<div>
			<div data-testid="data">{data()}</div>
			<div data-testid="page">{params().page}</div>
			<div data-testid="view">{params().view}</div>
			<div data-testid="q">{params().filters.q}</div>
			<button type="button" onClick={() => setParams({ view: "grid" })}>
				set view
			</button>
			<button type="button" onClick={() => setParams({ page: 5 })}>
				set page
			</button>
			<button type="button" onClick={() => setParams({ page: 1 })}>
				reset page
			</button>
			<button
				type="button"
				onClick={() => setParams({ filters: { q: "hello" } })}
			>
				set filters
			</button>
			<button
				type="button"
				onClick={() => setParams({ view: "grid", page: 2 })}
			>
				mixed batch
			</button>
			<button type="button" onClick={() => setParams({ other: 9 })}>
				set other
			</button>
			<div data-testid="tag">{params().tag ?? "none"}</div>
			<button type="button" onClick={() => setParams({ tag: "new" })}>
				set tag
			</button>
			<ViewOnly />
		</div>
	);
}

function ViewOnly() {
	const [view] = useSearchParam(definition, "view");
	const renderView = () => {
		viewRenders++;
		return view();
	};

	return <div data-testid="view-only">{renderView()}</div>;
}

async function renderTestRouter() {
	queryCalls = 0;
	viewRenders = 0;

	testCount++;
	const screen = await renderRoutes(
		[{ path: "/*rest", component: TestComponent }],
		{ history: "browser" },
	);
	await expect.element(screen.getByTestId("data")).toHaveTextContent("loaded");

	return {
		screen,
		router: {
			navigate: (to: string, options?: { replace?: boolean }) =>
				navigate(to, options),
		},
	};
}

function currentSearchParams() {
	return new URLSearchParams(window.location.search);
}

function holdQueries() {
	let release = () => {};
	queryGate = new Promise((resolve) => {
		release = resolve;
	});

	return () => {
		queryGate = null;
		release();
	};
}

afterEach(() => {
	queryGate = null;
	window.history.replaceState(null, "", window.location.pathname);
});

describe("useSearchParamsTyped", () => {
	test("writing a param no query is keyed on updates the URL and refetches nothing", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("view")).toHaveTextContent("list");
		const initialQueryCalls = queryCalls;

		await screen.getByRole("button", { name: "set view" }).click();

		await expect.element(screen.getByTestId("view")).toHaveTextContent("grid");
		expect(currentSearchParams().get("view")).toBe("grid");
		expect(queryCalls).toBe(initialQueryCalls);
	});

	test("writing a param a query is keyed on fetches it", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		const initialQueryCalls = queryCalls;

		await screen.getByRole("button", { name: "set page", exact: true }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");
		expect(currentSearchParams().get("page")).toBe("5");
		await expect.poll(() => queryCalls).toBeGreaterThan(initialQueryCalls);
	});

	test("a mixed batch carries both changes in one navigation", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");

		await screen.getByRole("button", { name: "mixed batch" }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("2");
		await expect.element(screen.getByTestId("view")).toHaveTextContent("grid");
		expect(currentSearchParams().get("page")).toBe("2");
		expect(currentSearchParams().get("view")).toBe("grid");
	});

	test("writes merge: params outside the batch are preserved", async () => {
		const { screen } = await renderTestRouter();
		window.history.replaceState(null, "", "?unrelated=yes&page=5");

		await screen.getByRole("button", { name: "set view" }).click();

		await expect.element(screen.getByTestId("view")).toHaveTextContent("grid");
		expect(currentSearchParams().get("unrelated")).toBe("yes");
		expect(currentSearchParams().get("page")).toBe("5");
	});

	test("values equal to their default are removed from the URL", async () => {
		const { screen, router } = await renderTestRouter();
		router.navigate(`${window.location.pathname}?page=5`, { replace: true });
		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");

		await screen.getByRole("button", { name: "reset page" }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		expect(currentSearchParams().has("page")).toBe(false);
	});

	test("declared resets reset other params on write", async () => {
		const { screen, router } = await renderTestRouter();
		router.navigate(`${window.location.pathname}?page=5`, { replace: true });
		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");

		await screen.getByRole("button", { name: "set filters" }).click();

		await expect.element(screen.getByTestId("q")).toHaveTextContent("hello");
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		expect(currentSearchParams().has("page")).toBe(false);
	});

	test("values reflect a write while its navigation is still loading", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		const releaseQueries = holdQueries();

		await screen.getByRole("button", { name: "set page", exact: true }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");
		expect(currentSearchParams().has("page")).toBe(false);

		releaseQueries();
		await expect.poll(() => currentSearchParams().get("page")).toBe("5");
	});

	test("writes made while a navigation is loading build on it", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		const releaseQueries = holdQueries();

		await screen.getByRole("button", { name: "set page", exact: true }).click();
		await screen.getByRole("button", { name: "set tag" }).click();
		await screen.getByRole("button", { name: "set other" }).click();
		releaseQueries();

		await expect.poll(() => currentSearchParams().get("page")).toBe("5");
		expect(currentSearchParams().get("tag")).toBe("new");
		expect(currentSearchParams().get("other")).toBe("9");
		await expect.element(screen.getByTestId("tag")).toHaveTextContent("new");
	});

	test("external navigation syncs the params", async () => {
		const { screen, router } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");

		router.navigate(`${window.location.pathname}?page=7`);

		await expect.element(screen.getByTestId("page")).toHaveTextContent("7");
	});
});

describe("useSearchParam", () => {
	test("rerenders only when the subscribed param changes", async () => {
		const { screen } = await renderTestRouter();
		await expect
			.element(screen.getByTestId("view-only"))
			.toHaveTextContent("list");
		const initialViewRenders = viewRenders;

		await screen.getByRole("button", { name: "set other" }).click();
		await expect.poll(() => currentSearchParams().get("other")).toBe("9");

		expect(viewRenders).toBe(initialViewRenders);

		await screen.getByRole("button", { name: "set view" }).click();
		await expect
			.element(screen.getByTestId("view-only"))
			.toHaveTextContent("grid");
		expect(viewRenders).toBeGreaterThan(initialViewRenders);
	});
});

describe("navigating to another route", () => {
	test("the leaving route keeps its params until it unmounts", async () => {
		const originalHref = window.location.href;
		const renderedViews: string[] = [];

		function ViewRecorder() {
			const [view] = useSearchParam(definition, "view");
			navigate = useNavigate();
			const recordedView = () => {
				renderedViews.push(view());
				return view();
			};

			return <div data-testid="recorded-view">{recordedView()}</div>;
		}

		window.history.replaceState(null, "", "/search-params-test-a?view=grid");

		try {
			const screen = await renderRoutes(
				[
					{ path: "/search-params-test-a", component: ViewRecorder },
					{
						path: "/search-params-test-b",
						component: () => <div data-testid="other-route">other</div>,
					},
				],
				{ history: "browser" },
			);
			await expect
				.element(screen.getByTestId("recorded-view"))
				.toHaveTextContent("grid");

			navigate("/search-params-test-b");
			await expect.element(screen.getByTestId("other-route")).toBeVisible();

			expect(renderedViews).not.toContain("list");
		} finally {
			window.history.replaceState(null, "", originalHref);
		}
	});
});

const storeDefinition = SearchParams.define({
	title: SP.param(v.string(), { default: "" }),
	tags: SP.param(v.array(v.string()), { default: [] }),
});

function StoreTestComponent() {
	const [params, setParams] = useSearchParamsStore(storeDefinition);
	navigate = useNavigate();

	return (
		<div>
			<div data-testid="store-title">{params.title}</div>
			<div data-testid="store-tags">{params.tags.join(",")}</div>
			<input
				aria-label="title"
				value={params.title}
				onInput={(event) => {
					const title = event.currentTarget.value;
					setParams((draft) => {
						draft.title = title;
					});
				}}
			/>
			<button
				type="button"
				onClick={() =>
					setParams((draft) => {
						draft.tags.push(`tag${draft.tags.length + 1}`);
					})
				}
			>
				add tag
			</button>
			<button
				type="button"
				onClick={() =>
					setParams(
						(draft) => {
							draft.title = "local";
						},
						{ writeUrl: false },
					)
				}
			>
				set title locally
			</button>
		</div>
	);
}

async function renderStoreTestRouter(search = "") {
	window.history.replaceState(null, "", `/store-test-a${search}`);

	const screen = await renderRoutes(
		[
			{ path: "/store-test-a", component: StoreTestComponent },
			{
				path: "/store-test-b",
				component: () => <div data-testid="other-route">other</div>,
			},
		],
		{ history: "browser" },
	);
	await expect.element(screen.getByTestId("store-title")).toBeInTheDocument();

	return screen;
}

describe("useSearchParamsStore", () => {
	test("is seeded from the URL", async () => {
		const screen = await renderStoreTestRouter("?title=hello&tags=a&tags=b");

		await expect
			.element(screen.getByTestId("store-title"))
			.toHaveTextContent("hello");
		await expect
			.element(screen.getByTestId("store-tags"))
			.toHaveTextContent("a,b");
	});

	test("a change shows at once and is written to the URL", async () => {
		const screen = await renderStoreTestRouter();

		await screen.getByRole("button", { name: "add tag" }).click();

		await expect
			.element(screen.getByTestId("store-tags"))
			.toHaveTextContent("tag1");
		await expect
			.poll(() => currentSearchParams().getAll("tags"))
			.toEqual(["tag1"]);
	});

	test("quick changes are written to the URL in few writes, ending with the last", async () => {
		const screen = await renderStoreTestRouter();
		const replaceState = vi.spyOn(window.history, "replaceState");

		try {
			await screen.getByLabelText("title").fill("");
			for (const letter of "abcdefghij") {
				await screen
					.getByLabelText("title")
					.fill(`${currentTitleInput()}${letter}`);
			}

			await expect
				.poll(() => currentSearchParams().get("title"))
				.toBe("abcdefghij");
			expect(replaceState.mock.calls.length).toBeLessThan(10);
		} finally {
			replaceState.mockRestore();
		}
	});

	test("changes made while a write is on its way are kept", async () => {
		const screen = await renderStoreTestRouter();

		await screen.getByRole("button", { name: "add tag" }).click();
		await screen.getByRole("button", { name: "add tag" }).click();
		await screen.getByRole("button", { name: "add tag" }).click();

		await expect
			.poll(() => currentSearchParams().getAll("tags"))
			.toEqual(["tag1", "tag2", "tag3"]);
		await expect
			.element(screen.getByTestId("store-tags"))
			.toHaveTextContent("tag1,tag2,tag3");
	});

	test("a change made with writeUrl false is carried by the next write", async () => {
		const screen = await renderStoreTestRouter();

		await screen.getByRole("button", { name: "set title locally" }).click();
		await expect
			.element(screen.getByTestId("store-title"))
			.toHaveTextContent("local");
		expect(currentSearchParams().has("title")).toBe(false);

		await screen.getByRole("button", { name: "add tag" }).click();

		await expect.poll(() => currentSearchParams().get("title")).toBe("local");
	});

	test("a navigation bringing other values seeds the store again", async () => {
		const screen = await renderStoreTestRouter("?title=first");
		await expect
			.element(screen.getByTestId("store-title"))
			.toHaveTextContent("first");

		navigate("/store-test-a?title=second");

		await expect
			.element(screen.getByTestId("store-title"))
			.toHaveTextContent("second");
	});

	test("a navigation bringing other values replaces what was changed in the store", async () => {
		const screen = await renderStoreTestRouter();
		await screen.getByLabelText("title").fill("edited");
		await expect.poll(() => currentSearchParams().get("title")).toBe("edited");

		navigate("/store-test-a?title=linked");

		await expect
			.element(screen.getByTestId("store-title"))
			.toHaveTextContent("linked");
	});

	test("a write still waiting is written before navigating away", async () => {
		const screen = await renderStoreTestRouter();
		await screen.getByRole("button", { name: "add tag" }).click();
		await expect
			.poll(() => currentSearchParams().getAll("tags"))
			.toEqual(["tag1"]);

		await screen.getByRole("button", { name: "add tag" }).click();
		navigate("/store-test-b");
		await expect.element(screen.getByTestId("other-route")).toBeVisible();
		window.history.back();

		await expect
			.poll(() => new URLSearchParams(window.location.search).getAll("tags"))
			.toEqual(["tag1", "tag2"]);
		await expect
			.element(screen.getByTestId("store-tags"))
			.toHaveTextContent("tag1,tag2");
	});
});

function currentTitleInput() {
	return (
		document.querySelector('input[aria-label="title"]') as HTMLInputElement
	).value;
}

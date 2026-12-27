import { query, useLocation, useNavigate } from "@solidjs/router";
import {
	configureServerFunctionsClient,
	createServerReference,
} from "@solidjs/web/server-functions";
import { createMemo, type ParentProps } from "solid-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderRoutes } from "~/utils/test-render";
import { loadForPage } from "./navigation-target";
import { sendPagePathWithServerFunctionCalls } from "./page-path";
import { PAGE_PATH_HEADER } from "./page-path-header";

const rootQueries = vi.hoisted(() => ({
	functions: [] as Array<{ read: unknown; key: string }>,
}));

vi.mock("~/features/layout/api/root-queries", () => ({
	ROOT_QUERY_FUNCTIONS: rootQueries.functions,
}));

let testCount = 0;
/** The page paths the root query was read for. */
let readFor: string[] = [];
let redirectResponses: Response[] = [];

describe("sendPagePathWithServerFunctionCalls", () => {
	beforeEach(() => {
		readFor = [];
		redirectResponses = [];
	});

	test("a root query redirecting its page to another one is read again for that page", async () => {
		const { navigate, screen } = await renderWithRootQuery();

		navigate("/closed");

		await expect.element(screen.getByTestId("suspended")).toBeVisible();
		await expect
			.element(screen.getByTestId("viewer"))
			.toHaveTextContent("viewer of /suspended");
		expect(readFor.slice(-2)).toEqual(["/closed", "/suspended"]);
	});

	test("reads the body of a redirected response so the request completes", async () => {
		const { navigate, screen } = await renderWithRootQuery();

		navigate("/closed");

		await expect.element(screen.getByTestId("suspended")).toBeVisible();
		expect(redirectResponses).toHaveLength(1);
		await expect
			.poll(() => redirectResponses.every((response) => response.bodyUsed))
			.toBe(true);
	});
});

/** Answers a read of the root query as the ban check does: with a redirect on a page that isn't open. */
async function fakeServer(_input: RequestInfo | URL, init?: RequestInit) {
	const pagePath = decodeURIComponent(
		new Headers(init?.headers).get(PAGE_PATH_HEADER) ?? "",
	);
	readFor.push(pagePath);

	if (pagePath === "/closed") {
		const response = new Response("null", {
			headers: {
				"X-Server-Function-Redirect": `302 ${window.location.origin}/suspended`,
			},
		});
		redirectResponses.push(response);

		return response;
	}

	return Response.json(`viewer of ${pagePath}`, {
		headers: { "X-Server-Function-Format": "8" },
	});
}

async function renderWithRootQuery() {
	const name = `viewer-${++testCount}`;
	const read = createServerReference(name, "read") as unknown as (
		page: string,
	) => Promise<string>;
	rootQueries.functions.splice(0, Number.POSITIVE_INFINITY, {
		read: { id: name },
		key: name,
	});
	const viewer = query(read, name);
	sendPagePathWithServerFunctionCalls();
	configureServerFunctionsClient({ fetch: fakeServer });

	let navigate!: (to: string) => void;

	function Root(props: ParentProps) {
		const location = useLocation();
		navigate = useNavigate();
		const data = createMemo(() => {
			const { pathname } = location;

			return loadForPage(pathname, () => viewer(pathname));
		});

		return (
			<>
				<p data-testid="viewer">{data()}</p>
				{props.children}
			</>
		);
	}

	const screen = await renderRoutes([
		{
			path: "/",
			component: Root,
			children: [
				{ path: "/" },
				{ path: "/closed", component: () => <p data-testid="closed" /> },
				{
					path: "/suspended",
					component: () => <p data-testid="suspended">Suspended</p>,
				},
			],
		},
	]);
	await expect.element(screen.getByTestId("viewer")).toBeInTheDocument();

	return { navigate, screen };
}

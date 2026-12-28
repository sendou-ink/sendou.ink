import {
	configureServerFunctionsClient,
	createServerReference,
	GET,
} from "@solidjs/web/server-functions";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readServerFunctionsByBuild } from "./reads-by-build";

vi.mock("~/utils/git-commit", () => ({ GIT_COMMIT: "abc123" }));

type ServerFunction = (...args: string[]) => Promise<unknown>;

const write = createServerReference(
	"write",
	"write",
) as unknown as ServerFunction;
const read = GET(
	createServerReference("read", "read") as unknown as ServerFunction,
) as unknown as ServerFunction;

let requestedUrls: URL[] = [];

describe("readServerFunctionsByBuild", () => {
	beforeEach(() => {
		requestedUrls = [];
		vi.spyOn(window, "fetch").mockImplementation(async (input) => {
			requestedUrls.push(new URL(String(input), window.location.origin));

			return Response.json("answer", {
				headers: { "X-Server-Function-Format": "8" },
			});
		});
		readServerFunctionsByBuild();
	});

	afterEach(() => {
		configureServerFunctionsClient({ fetch: window.fetch });
	});

	test.each([
		{ why: "without arguments", args: [] },
		{ why: "with arguments", args: ["splattershot", "a&b"] },
	])(
		"a read $why names the build and keeps its arguments",
		async ({ args }) => {
			await read(...args);

			const { searchParams } = requestedUrls[0];
			expect(searchParams.get("build")).toBe("abc123");
			expect(JSON.parse(searchParams.get("args") ?? "")).toEqual(args);
		},
	);

	test("a mutation is sent to its URL as is", async () => {
		await write("value");

		expect(requestedUrls[0].search).toBe("");
	});
});

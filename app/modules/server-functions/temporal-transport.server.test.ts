import { createHydrationSerializer } from "@solidjs/web/serialization";
import {
	configureServerFunctionsClient,
	createServerReference,
	GET,
} from "@solidjs/web/server-functions/client";
import { enableRichArguments } from "@solidjs/web/server-functions/rich-args";
import {
	createServerReference as createServerFunction,
	GET as declareRead,
	handleServerFunctionRequest,
	registerServerReference,
} from "@solidjs/web/server-functions/server";
import { beforeEach, describe, expect, test } from "vitest";
import { plainJsonHydrationPlugin } from "./plain-json.server";

type Echo = (...args: unknown[]) => Promise<unknown>;

const ORIGIN = "http://localhost";

const VALUES = [
	Temporal.Instant.from("2027-01-01T10:20:30Z"),
	Temporal.PlainDate.from("2027-01-01"),
	Temporal.PlainDateTime.from("2027-01-01T10:20"),
	Temporal.PlainYearMonth.from("2027-01"),
	Temporal.ZonedDateTime.from("2027-01-01T10:20[Europe/Helsinki]"),
	Temporal.Duration.from({ hours: 2 }),
];

let requestedUrls: string[] = [];
let receivedArgs: unknown[] = [];

const echo = async (...args: unknown[]) => {
	receivedArgs = args;

	return { rows: args };
};
declareRead(createServerFunction(registerServerReference("read", echo)));
registerServerReference("write", echo);

const query = GET(createServerReference("read") as never) as unknown as Echo;
const mutation = createServerReference("write") as unknown as Echo;

describe("server functions", () => {
	beforeEach(() => {
		requestedUrls = [];
		receivedArgs = [];
		configureServerFunctionsClient({
			fetch: async (url, init) => {
				const request = new Request(new URL(String(url), ORIGIN), init);
				request.headers.set("Origin", ORIGIN);
				requestedUrls.push(request.url);

				return handleServerFunctionRequest(request, {
					provideEvent: (_event, fn) => fn(),
				});
			},
		});
		enableRichArguments();
	});

	test.each([
		{ kind: "query", call: query },
		{ kind: "mutation", call: mutation },
	])("a $kind takes and answers with every Temporal type", async ({ call }) => {
		const answer = (await call(...VALUES)) as { rows: unknown[] };

		expectSameValues(receivedArgs, VALUES);
		expectSameValues(answer.rows, VALUES);
	});

	test("plain arguments are still sent as plain JSON", async () => {
		await query({ id: 1 });

		expect(requestedUrls[0]).toContain(
			`?args=${encodeURIComponent('[{"id":1}]')}`,
		);
	});
});

describe("hydration data", () => {
	test("carries Temporal values next to plain ones", () => {
		const script = hydrationScript({ plain: { id: 1 }, rows: VALUES });

		const answer = readInBrowser(script);

		expect(answer.plain).toEqual({ id: 1 });
		expectSameValues(answer.rows, VALUES);
	});
});

function hydrationScript(value: unknown) {
	let script = "";
	const serializer = createHydrationSerializer({
		plugins: [plainJsonHydrationPlugin as never],
		onData: (data) => {
			script += `${data};`;
		},
	});
	serializer.write("answer", value);
	serializer.flush();

	return script;
}

function readInBrowser(script: string) {
	return new Function(
		`const $R = [], _$HY = { r: {} }; ${script} return _$HY.r.answer;`,
	)() as { plain: unknown; rows: unknown[] };
}

function expectSameValues(actual: unknown[], expected: typeof VALUES) {
	expect(actual.map((value) => value?.constructor)).toEqual(
		expected.map((value) => value.constructor),
	);
	expect(actual.map(String)).toEqual(expected.map(String));
}

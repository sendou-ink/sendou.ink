import { clientOnly } from "@solidjs/web";
import { Errored } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";

const Unloadable = clientOnly<{ Page: () => string }, "Page">(
	() => Promise.reject(new Error("Failed to fetch")),
	{ export: "Page" },
);

// ours: patches/@solidjs__web
describe("clientOnly", () => {
	test("shows the error boundary when its chunk can't be loaded", async () => {
		const screen = await render(() => (
			<Errored fallback={<p>Error page</p>}>
				<Unloadable fallback={<p>Loading</p>} />
			</Errored>
		));

		await expect.element(screen.getByText("Error page")).toBeInTheDocument();
	});
});

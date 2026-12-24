import { query } from "@solidjs/router";
import { createMemo, Errored, Loading } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { Catcher } from "./Catcher";

describe("Catcher", () => {
	test("leaves the URL's search params, e.g. an OBS URL's secret key, out of the error report", async () => {
		const screen = await render(
			() => <Catcher error={new Error("Loader failed")} />,
			{ path: "/broadcast/program?key=secret123" },
		);

		const report = screen.getByRole("textbox");
		await expect.element(report).toBeVisible();
		const reportText = (report.element() as HTMLTextAreaElement).value;

		expect(reportText).toContain("URL: /broadcast/program\n");
		expect(reportText).not.toContain("secret123");
		expect(document.body.innerHTML).not.toContain("secret123");
	});

	test("doesn't read a page's query again after it answered with a 401", async () => {
		let reads = 0;
		const pageData = query(async () => {
			reads++;
			throw new Response(null, { status: 401 });
		}, "catcherTestPageData");
		function Page() {
			const data = createMemo(() => pageData());

			return <div>{String(data())}</div>;
		}

		const screen = await render(() => (
			<Errored fallback={(error) => <Catcher error={error()} />}>
				<Loading>
					<Page />
				</Loading>
			</Errored>
		));

		await expect
			.element(screen.getByText("Authentication required"))
			.toBeInTheDocument();
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(reads).toBe(1);
	});
});

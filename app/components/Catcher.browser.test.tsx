import { query } from "@solidjs/router";
import { createMemo, Errored, Loading } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import type { LayoutData } from "~/features/layout/api/root-queries";
import { LayoutDataProvider } from "~/features/layout/LayoutDataProvider";
import { render } from "~/utils/test-render";
import { LAYOUT_DATA_ROUTE } from "~/utils/urls";
import { Catcher } from "./Catcher";

const LAYOUT_DATA = {
	loggedInUserId: null,
	buildCommit: "",
} as LayoutData;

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

	test("asks for the layout's data, whose build commit tells of a deploy", async () => {
		const fetchSpy = vi
			.spyOn(window, "fetch")
			.mockResolvedValue(new Response(null, { status: 503 }));

		await render(() => (
			<LayoutDataProvider data={LAYOUT_DATA}>
				<Catcher error={new TypeError("posts is undefined")} />
			</LayoutDataProvider>
		));

		await vi.waitFor(() =>
			expect(fetchSpy).toHaveBeenCalledExactlyOnceWith(LAYOUT_DATA_ROUTE),
		);
		fetchSpy.mockRestore();
	});
});

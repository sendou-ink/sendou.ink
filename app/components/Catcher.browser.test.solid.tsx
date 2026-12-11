// twin-of: Catcher.browser.test.tsx@efbe89075c7c
// twin-of: Catcher.browser.test.tsx@0
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render.solid";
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
});

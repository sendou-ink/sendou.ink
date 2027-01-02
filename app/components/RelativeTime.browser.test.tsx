import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render";
import { RelativeTime } from "./RelativeTime";

const FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
	hour: "numeric",
	minute: "numeric",
	day: "numeric",
	month: "numeric",
	timeZoneName: "short",
};

function renderRelativeTime(time: Temporal.Instant) {
	return render(() => <RelativeTime time={time}>3 days ago</RelativeTime>);
}

function expectedTitle(time: Temporal.Instant) {
	const language =
		navigator.languages.find(
			(lang) => lang.split("-")[0].toLowerCase() === "en",
		) ?? "en";

	return new Intl.DateTimeFormat(language, FORMAT_OPTIONS).format(
		time.epochMilliseconds,
	);
}

describe("RelativeTime", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	test("tooltip shows the exact time", async () => {
		const time = Temporal.Instant.from("2025-08-02T12:00:00Z");

		const screen = await renderRelativeTime(time);

		const abbr = screen.getByText("3 days ago");
		await expect.element(abbr).toBeVisible();

		expect(abbr.element().getAttribute("title")).toBe(expectedTitle(time));
	});

	test("tooltip is in UTC when the browser doesn't know its zone", async () => {
		vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("Etc/Unknown");

		const screen = await renderRelativeTime(
			Temporal.Instant.from("2025-08-02T12:00:00Z"),
		);

		await expect
			.element(screen.getByText("3 days ago"))
			.toHaveAttribute("title", expect.stringContaining("UTC"));
	});
});

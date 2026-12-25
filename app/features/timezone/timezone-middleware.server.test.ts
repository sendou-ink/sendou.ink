import { describe, expect, test, vi } from "vitest";
import { createRouterContextProvider } from "~/utils/http";
import { getViewerTimezone } from "./timezone-context.server";
import { timezoneMiddleware } from "./timezone-middleware.server";

describe("timezoneMiddleware", () => {
	const viewerTimezoneOf = async (cookie: string) => {
		let timezone: string | null | undefined;
		const request = new Request("http://localhost/", {
			headers: { Cookie: cookie },
		});

		await timezoneMiddleware(
			{
				request,
				url: new URL(request.url),
				params: {},
				pattern: "/",
				context: createRouterContextProvider(),
			},
			async () => {
				timezone = getViewerTimezone();
				return new Response();
			},
		);

		return timezone;
	};

	test.each([
		["another letter case", "aMeRiCa/New_York", "America/New_York"],
		["a name Firefox and Safari report", "Asia/Kolkata", "Asia/Kolkata"],
		["a name Chrome reports", "Asia/Calcutta", "Asia/Calcutta"],
		["a renamed zone", "Europe/Kyiv", "Europe/Kyiv"],
		["UTC", "UTC", "UTC"],
		["not a timezone", "Not/AZone", null],
	])("%s: %s -> %s", async (_why, name, expected) => {
		expect(await viewerTimezoneOf(`timezone=${name}`)).toBe(expected);
	});

	test.each(["America/New_York", "America/Indianapolis"])(
		"creates no formatter on every request for %s",
		async (name) => {
			await viewerTimezoneOf(`timezone=${name}`);
			const createFormatter = vi.spyOn(Intl, "DateTimeFormat");

			await viewerTimezoneOf(`timezone=${name}`);

			expect(createFormatter).not.toHaveBeenCalled();
			createFormatter.mockRestore();
		},
	);
});

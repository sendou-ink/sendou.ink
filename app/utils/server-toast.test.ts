import { describe, expect, test } from "vitest";
import { flashToastCookie, flashToastFromCookies } from "./server-toast";

describe("flashToastFromCookies", () => {
	test.each([
		"Bo3 & Bo5 updated",
		"Set #3; reported",
		"100% complete",
		"Team + org = linked",
		"error.名前",
	])("round trips %s", (message) => {
		for (const variant of ["success", "error"] as const) {
			const [cookie] = flashToastCookie({ message, variant }).split("; ");

			expect(flashToastFromCookies(`theme=dark; ${cookie}; tz=UTC`)).toEqual({
				message,
				variant,
			});
		}
	});

	test.each([
		{ why: "no cookies", cookies: "" },
		{ why: "other cookies", cookies: "theme=dark" },
		{ why: "a cleared cookie", cookies: "flash_toast=" },
		{ why: "an unknown variant", cookies: "flash_toast=info.Hello" },
		{ why: "a malformed message", cookies: "flash_toast=error.%E0%A4%A" },
	])("is null for $why", ({ cookies }) => {
		expect(flashToastFromCookies(cookies)).toBeNull();
	});
});

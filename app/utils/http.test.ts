import { describe, expect, test } from "vitest";
import { redirect, safeReturnTo } from "./http";

describe("redirect", () => {
	test("answers 302 with the Location header by default", () => {
		const response = redirect("/to/1");

		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe("/to/1");
	});

	test("keeps the given status and headers", () => {
		const response = redirect("/u/sendou", {
			status: 301,
			headers: { "Set-Cookie": "theme=x" },
		});

		expect(response.status).toBe(301);
		expect(response.headers.get("Set-Cookie")).toBe("theme=x");
		expect(response.headers.get("Location")).toBe("/u/sendou");
	});

	test.each([
		{ why: "relative path", url: "/settings" },
		{ why: "explicit https URL", url: "https://discord.com/oauth2" },
		{ why: "protocol-relative URL", url: "//cdn.sendou.ink/x.png" },
	])("accepts a $why", ({ url }) => {
		expect(redirect(url).headers.get("Location")).toBe(url);
	});

	test.each([
		{ why: "scheme without slashes", url: "http:evil.com" },
		{ why: "single slash", url: "https:/evil.com" },
	])("refuses an obfuscated external URL ($why)", ({ url }) => {
		expect(() => redirect(url)).toThrow("External navigation is not allowed");
	});
});

describe("safeReturnTo()", () => {
	test.each([
		["/u/sendou", "a same-site path"],
		["/calendar?page=2", "a path with search params"],
		["/", "the root path"],
	])("returns %s (%s)", (value) => {
		expect(safeReturnTo(value)).toBe(value);
	});

	test.each([
		["//evil.com", "protocol-relative URL"],
		["/\\evil.com", "backslash the browser normalises to a slash"],
		["/\\\\evil.com", "double backslash"],
		["https://evil.com", "absolute URL"],
		["evil.com", "no leading slash"],
		["\\/evil.com", "leading backslash"],
		["/\t/evil.com", "tab the browser drops"],
		["/\n/evil.com", "line break the browser drops"],
		["/u/名前", "non-ASCII character"],
	])("returns null for %s (%s)", (value) => {
		expect(safeReturnTo(value)).toBeNull();
	});

	test("returns null for a non-string value", () => {
		expect(safeReturnTo(null)).toBeNull();
	});
});

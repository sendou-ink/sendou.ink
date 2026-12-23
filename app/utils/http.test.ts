import { describe, expect, test } from "vitest";
import {
	createRouterContext,
	createRouterContextProvider,
	redirect,
} from "./http";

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

describe("createRouterContextProvider", () => {
	test("gives back the value set for a context", () => {
		const context = createRouterContext<string>();
		const provider = createRouterContextProvider();

		provider.set(context, "fi");

		expect(provider.get(context)).toBe("fi");
	});

	test("falls back to the context's default value", () => {
		expect(createRouterContextProvider().get(createRouterContext("en"))).toBe(
			"en",
		);
	});

	test("throws for a context without a value or default", () => {
		expect(() =>
			createRouterContextProvider().get(createRouterContext<string>()),
		).toThrow("No value found for context");
	});
});

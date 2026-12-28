import { describe, expect, test } from "vitest";
import { needsDocumentLoad } from "./resource-route-match";

const DISPLAY = "/to/1/stations/display";

describe("needsDocumentLoad", () => {
	test.each([
		{ why: "page to page", from: "/", to: "/to/1", expected: false },
		{ why: "to a resource route", from: "/", to: "/to/1/subs", expected: true },
		{ why: "to a bare page", from: "/to/1", to: DISPLAY, expected: true },
		{ why: "from a bare page", from: DISPLAY, to: "/to/1", expected: true },
		{ why: "within a bare page", from: DISPLAY, to: DISPLAY, expected: false },
	])("$why -> $expected", ({ from, to, expected }) => {
		expect(
			needsDocumentLoad({
				from,
				to,
				resourcePatterns: ["/to/:id/subs"],
				pagePatterns: ["/", "/to/:id", "/to/:id/stations/display"],
				barePatterns: ["/to/:id/stations/display"],
			}),
		).toBe(expected);
	});
});

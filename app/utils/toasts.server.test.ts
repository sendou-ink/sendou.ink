import type { ResponseEnvelope } from "@solidjs/web";
import { describe, expect, test } from "vitest";
import { redirect } from "./http";
import { flashToastFromCookies, type ToastAnswer } from "./server-toast";
import {
	errorToast,
	errorToastIfFalsy,
	errorToastMessageOf,
	successToast,
	successToastWithRedirect,
} from "./toasts.server";

const captureRedirect = (fn: () => void) => {
	try {
		fn();
	} catch (thrown) {
		if (thrown instanceof Response) return thrown;
		throw thrown;
	}
	return null;
};

describe("successToastWithRedirect()", () => {
	const redirectWith = (headers?: HeadersInit) =>
		captureRedirect(() =>
			successToastWithRedirect({
				message: "Logged in",
				url: "/to/1/brackets?bracket=1#top",
				headers,
			}),
		);

	test("redirects to the url as it is, the toast in a cookie", () => {
		const response = redirectWith()!;

		expect(response.headers.get("Location")).toBe(
			"/to/1/brackets?bracket=1#top",
		);
		expect(flashToastFromCookies(response.headers.get("Set-Cookie")!)).toEqual({
			message: "Logged in",
			variant: "success",
		});
	});

	test("keeps the cookies already set", () => {
		const response = redirectWith([["Set-Cookie", "session=1"]])!;

		expect(response.headers.getSetCookie()).toEqual([
			"session=1",
			expect.stringContaining("Logged%20in"),
		]);
	});
});

describe("errorToast()", () => {
	test("throws the toast as the answer, refreshing nothing", () => {
		const thrown = captureRedirect(() => errorToast("No"))!;

		expect(errorToastMessageOf(thrown)).toBe("No");
		expect(thrown.headers.get("Location")).toBeNull();
		expect(thrown.headers.get("X-Revalidate")).toBe(",");
	});

	test("refreshes the queries named", () => {
		const thrown = captureRedirect(() =>
			errorToastIfFalsy(false, "Post not found", { revalidate: ["posts"] }),
		)!;

		expect(thrown.headers.get("X-Revalidate")).toBe("posts");
	});
});

describe("errorToastMessageOf()", () => {
	test.each([
		{
			why: "a success toast",
			value: successToast("Saved", { revalidate: [] }),
		},
		{ why: "a redirect", value: redirect("/") },
		{ why: "an error", value: new Error("No") },
		{ why: "nothing", value: undefined },
	])("is null for $why", ({ value }) => {
		expect(errorToastMessageOf(value)).toBeNull();
	});
});

describe("successToast()", () => {
	test("redirects along with the toast", () => {
		const answer = successToast("Tournament finalized", {
			revalidate: "*",
			redirectTo: "/to/1/results",
		}) as unknown as ResponseEnvelope<ToastAnswer>;

		expect(answer.value).toEqual({
			toast: { message: "Tournament finalized", variant: "success" },
		});
		expect(answer.status).toBe(302);
		expect(answer.headers.get("Location")).toBe("/to/1/results");
	});
});

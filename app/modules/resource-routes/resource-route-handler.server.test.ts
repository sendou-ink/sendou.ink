import * as v from "valibot";
import { describe, expect, test } from "vitest";
import { redirect } from "~/utils/http";
import { notFound } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import {
	defineHandler,
	type HandlerArgs,
	responseOf,
} from "./resource-route-handler.server";

const bodySchema = v.object({ name: v.pipe(v.string(), v.minLength(1)) });

const echo = defineHandler(
	{ params: idObject, body: bodySchema },
	async ({ params, body }) => ({ params, body }),
);

describe("defineHandler", () => {
	test.each([
		{ why: "JSON", body: { name: "Team" } },
		{
			why: "JSON sent without its content type",
			body: JSON.stringify({ name: "Team" }),
		},
		{ why: "form data", body: new URLSearchParams({ name: "Team" }) },
	])("passes parsed params and a body of $why", async ({ body }) => {
		expect(await echo(handlerArgs({ params: { id: "1" }, body }))).toEqual({
			params: { id: 1 },
			body: { name: "Team" },
		});
	});

	test.each([
		{ why: "invalid params", id: "x", body: { name: "Team" }, status: 404 },
		{ why: "an invalid body", id: "1", body: { name: "" }, status: 400 },
		{ why: "malformed JSON", id: "1", body: "{", status: 400 },
	])("answers $why with a $status", async ({ id, body, status }) => {
		const response = await responseOf(
			echo,
			handlerArgs({ params: { id }, body }),
		);

		expect(response.status).toBe(status);
	});

	test("sends an invalid form of a document back to its page with an error toast", async () => {
		const handler = defineHandler(
			{ body: bodySchema, onInvalidBody: "errorToast" },
			async ({ body }) => body,
		);

		const response = await responseOf(
			handler,
			handlerArgs({ body: new URLSearchParams({ name: "" }) }),
		);

		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toContain("__error");
	});

	test("reads an empty body as an empty object", async () => {
		const handler = defineHandler(
			{ body: v.object({ returnTo: v.optional(v.string()) }) },
			async ({ body }) => body,
		);

		expect(await handler(handlerArgs({ body: "" }))).toEqual({});
	});

	test("leaves the body unread and the params raw without schemas", async () => {
		const handler = defineHandler(async ({ params, request }) => ({
			params,
			bodyUsed: request.bodyUsed,
		}));

		expect(
			await handler(handlerArgs({ params: { slug: "abc" }, body: "text" })),
		).toEqual({ params: { slug: "abc" }, bodyUsed: false });
	});
});

describe("responseOf", () => {
	test.each([
		{ why: "an object", answer: { a: 1 }, body: '{"a":1}', type: "json" },
		{ why: "null", answer: null, body: "null", type: "json" },
		{ why: "a string", answer: "hello", body: "hello", type: "text/plain" },
	])("answers with $why", async ({ answer, body, type }) => {
		const response = await responseOf(() => answer, handlerArgs());

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toContain(type);
		expect(await response.text()).toBe(body);
	});

	test.each([
		{ why: "an error status", thrower: () => notFound(), status: 404 },
		{
			why: "a redirect",
			thrower: () => {
				throw redirect("/");
			},
			status: 302,
		},
	])("answers with $why thrown", async ({ thrower, status }) => {
		expect((await responseOf(thrower, handlerArgs())).status).toBe(status);
	});

	test("throws an unexpected error on", async () => {
		const handler = async () => {
			throw new Error("unexpected");
		};

		await expect(responseOf(handler, handlerArgs())).rejects.toThrow(
			"unexpected",
		);
	});
});

function handlerArgs({
	params = {},
	body,
}: {
	params?: Record<string, string>;
	body?: Record<string, unknown> | URLSearchParams | string;
} = {}): HandlerArgs {
	const isJson = typeof body === "object" && !(body instanceof URLSearchParams);
	const request = new Request("http://app.com/path", {
		method: "POST",
		body: isJson ? JSON.stringify(body) : body,
		headers: isJson ? { "Content-Type": "application/json" } : {},
	});

	return { request, params, url: new URL(request.url) };
}

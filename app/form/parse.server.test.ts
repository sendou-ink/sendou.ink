import { describe, expect, test } from "vitest";
import { requestBodyToObject } from "./parse.server";

const MAX_BYTES = 1_000;

describe("requestBodyToObject", () => {
	test.each([
		{ why: "multipart form data", encode: multipart },
		{ why: "URL encoded form data", encode: urlEncoded },
		{ why: "JSON", encode: json },
	])("reads a chunked body of $why within the limit", async ({ encode }) => {
		const request = chunkedRequest(encode("ä".repeat(100)));

		expect(await requestBodyToObject(request, MAX_BYTES)).toEqual({
			name: "ä".repeat(100),
		});
	});

	test.each([
		{ why: "multipart form data", encode: multipart },
		{ why: "URL encoded form data", encode: urlEncoded },
		{ why: "JSON", encode: json },
	])(
		"refuses a chunked body of $why over the limit without reading the rest of it",
		async ({ encode }) => {
			let isCanceled = false;
			const request = chunkedRequest(encode("a".repeat(MAX_BYTES)), () => {
				isCanceled = true;
			});

			await expect(
				requestBodyToObject(request, MAX_BYTES),
			).rejects.toMatchObject({ status: 413 });
			expect(isCanceled).toBe(true);
		},
	);

	test("refuses a body by its Content-Length before reading it", async () => {
		const request = new Request("http://app.com/path", {
			method: "POST",
			body: "{}",
			headers: { "Content-Length": String(MAX_BYTES + 1) },
		});

		await expect(requestBodyToObject(request, MAX_BYTES)).rejects.toMatchObject(
			{ status: 413 },
		);
		expect(request.bodyUsed).toBe(false);
	});
});

function multipart(name: string) {
	const formData = new FormData();
	formData.set("name", name);

	return new Response(formData);
}

function urlEncoded(name: string) {
	return new Response(new URLSearchParams({ name }));
}

function json(name: string) {
	return Response.json({ name });
}

/** A request streaming the encoded body in small chunks without a `Content-Length`. */
function chunkedRequest(encoded: Response, onCancel?: () => void) {
	const chunkSize = 7;
	let bytes: Uint8Array | null = null;
	let position = 0;

	return new Request("http://app.com/path", {
		method: "POST",
		headers: { "Content-Type": encoded.headers.get("Content-Type")! },
		body: new ReadableStream({
			async pull(controller) {
				bytes ??= new Uint8Array(await encoded.arrayBuffer());
				if (position >= bytes.byteLength) return controller.close();

				controller.enqueue(bytes.slice(position, position + chunkSize));
				position += chunkSize;
			},
			cancel: onCancel,
		}),
		duplex: "half",
	} as RequestInit);
}

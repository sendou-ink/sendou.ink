import { markSafeError } from "@solidjs/web";
import * as v from "valibot";
import type { Params } from "./http";
import type { AnySyncSchema } from "./schema";

/** Throws a HTTP 404 (Not Found) response, ending execution of the query/mutation early */
export function notFound(): never {
	throw statusResponse(404);
}

export function badRequest(): never {
	throw statusResponse(400);
}

export function unauthorized(): never {
	throw statusResponse(401);
}

export function forbidden(): never {
	throw statusResponse(403);
}

export function notFoundIfNullish<T>(value: T | null | undefined): T {
	if (value === null || value === undefined) notFound();

	return value;
}

export function unauthorizedIfFalsy<T>(value: T | null | undefined): T {
	if (!value) unauthorized();

	return value;
}

export function badRequestIfFalsy<T>(value: T | null | undefined): T {
	if (!value) badRequest();

	return value;
}

/** Parse params with the given schema. Throws HTTP 404 response if fails. */
export function parseParams<T extends AnySyncSchema>({
	params,
	schema,
}: {
	params: Params<string>;
	schema: T;
}): v.InferOutput<T> {
	const parsed = v.safeParse(schema, params);
	if (!parsed.success) notFound();

	return parsed.output;
}

/** A bodiless response of `status`, marked safe so production keeps it when it reaches the client (a query's 404 for the error page) instead of a generic `Error`. */
function statusResponse(status: number) {
	return markSafeError(new Response(null, { status }));
}

/**
 * The handlers of resource routes. A route module (`features/<feature>/routes/<x>.ts`) exports one per HTTP
 * method it answers, named after it: `export const GET = async ({ params }: HandlerArgs) => …`. One reading a body
 * is defined with {@link defineHandler}. Returns and throws are answers alike, see {@link responseOf}.
 */
import * as v from "valibot";
import {
	DEFAULT_MAX_BODY_BYTES,
	requestBodyToObject,
} from "~/form/parse.server";
import type { Params } from "~/utils/http";
import { logger } from "~/utils/logger";
import { badRequest, errorToast, parseParams } from "~/utils/remix.server";
import type { AnySchema, AnySyncSchema } from "~/utils/schema";

/** What a handler is called with. */
export interface HandlerArgs {
	request: Request;
	/** The request's URL. */
	url: URL;
	/** Params of the route's pattern, `undefined` for an optional one that is absent. */
	params: Params;
}

/** Answers a request: a `Response` as it is, a string as text, anything else as JSON. */
export type Handler = (args: HandlerArgs) => unknown;

/** The exports of a resource route's module that answer requests. */
export type ResourceRouteModule = Partial<
	Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE", Handler>
>;

type HandlerInputs<
	TParams extends AnySyncSchema | undefined,
	TBody extends AnySchema | undefined,
> = {
	params?: TParams;
	body?: TBody;
	/** `"errorToast"` for a form a document posts, which goes back to its page with a toast. Defaults to `"badRequest"`. */
	onInvalidBody?: "badRequest" | "errorToast";
};

type DefinedHandlerArgs<
	TParams extends AnySyncSchema | undefined,
	TBody extends AnySchema | undefined,
> = Omit<HandlerArgs, "params"> & {
	params: TParams extends AnySyncSchema ? v.InferOutput<TParams> : Params;
} & (TBody extends AnySchema
		? { body: v.InferOutput<TBody> }
		: // biome-ignore lint/complexity/noBannedTypes: {} models "no body"
			{});

/**
 * Handler with its inputs parsed before `handler` runs. Params failing their schema answer with a 404, a body (JSON
 * or form data) failing its schema per `onInvalidBody`. Without inputs to parse, the handler is the only argument.
 *
 * @example
 * export const POST = defineHandler(
 * 	{ params: idObject, body: seedsSchema },
 * 	async ({ params, body }) => { ... },
 * );
 */
export function defineHandler<
	TResult,
	TBody extends AnySchema | undefined = undefined,
	TParams extends AnySyncSchema | undefined = undefined,
>(
	inputs: HandlerInputs<TParams, TBody>,
	handler: (args: DefinedHandlerArgs<TParams, TBody>) => Promise<TResult>,
): (args: HandlerArgs) => Promise<TResult>;
export function defineHandler<TResult>(
	handler: (args: HandlerArgs) => Promise<TResult>,
): (args: HandlerArgs) => Promise<TResult>;
export function defineHandler(
	inputsOrHandler: HandlerInputs<any, any> | Handler,
	handlerIfInputs?: (args: never) => Promise<unknown>,
) {
	if (typeof inputsOrHandler === "function") return inputsOrHandler;

	const inputs = inputsOrHandler;
	const run = handlerIfInputs as (args: object) => Promise<unknown>;

	return async (args: HandlerArgs) => {
		const params = inputs.params
			? parseParams({ params: args.params, schema: inputs.params })
			: args.params;

		if (!inputs.body) return run({ ...args, params });

		const { data } = await requestBodyToObject(
			args.request,
			DEFAULT_MAX_BODY_BYTES,
		);
		const parsed = await v.safeParseAsync(inputs.body as AnySchema, data);
		if (!parsed.success) {
			logger.error("Invalid request body", v.flatten(parsed.issues));
			if (inputs.onInvalidBody === "errorToast") {
				errorToast("Validation failed");
			}
			badRequest();
		}

		return run({ ...args, params, body: parsed.output });
	};
}

/** Runs a handler to the `Response` its client gets, thrown ones (`notFound()`, a redirect) included. Other errors are thrown on. */
export async function responseOf(
	handler: Handler,
	args: HandlerArgs,
): Promise<Response> {
	let answer: unknown;
	try {
		answer = await handler(args);
	} catch (error) {
		if (error instanceof Response) return error;
		throw error;
	}

	if (answer instanceof Response) return answer;
	if (typeof answer === "string") return new Response(answer);

	return Response.json(answer);
}

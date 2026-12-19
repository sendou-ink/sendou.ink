/**
 * React Router's route `clientAction` export for the Solid build: a route module may export
 * `clientAction({ serverAction, params })`, which fetcher submissions to the route call in place of the
 * action. `serverAction()` runs the route's action, throwing what React Router's would (a route error
 * response for an error status, an `Error` for an unexpected one, the network's error when unreachable).
 * What the client action throws shows in the route's error boundary; returning {@link data} with an error
 * status skips the revalidation, as an action answering with one does.
 */
import {
	isRouteErrorResponse,
	isRouteErrorValue,
	type RemoteActionInput,
	type RouteErrorValue,
	routeErrorOf,
} from "./types";

interface ClientActionArgs {
	/** Runs the route's action and returns its result. */
	serverAction: <T = unknown>() => Promise<T>;
	params: Record<string, string>;
}

export type ClientAction = (args: ClientActionArgs) => unknown;

interface DataWithResponseInit<T> {
	type: "DataWithResponseInit";
	data: T;
	init: ResponseInit | null;
}

// XXX: no route exports a `clientAction` since the broadcast dashboard moved to mutations, delete with the glue
/**
 * React Router's `data()`: a client action's result with a status.
 * @internal
 */
export function data<T>(
	value: T,
	init?: number | ResponseInit,
): DataWithResponseInit<T> {
	return {
		type: "DataWithResponseInit",
		data: value,
		init: typeof init === "number" ? { status: init } : (init ?? null),
	};
}

/** Runs the route's client action for a submission: its result, whether to revalidate, or the error to show. */
export async function runClientAction(
	clientAction: ClientAction,
	act: (input: RemoteActionInput) => Promise<unknown>,
	input: RemoteActionInput,
): Promise<
	| { result: unknown; revalidate: boolean; error?: undefined }
	| { error: RouteErrorValue }
> {
	try {
		const returned = await clientAction({
			params: input.params,
			serverAction: async <T>() => {
				const result = await act(input);
				if (isRouteErrorValue(result)) throw routeErrorOf(result);

				return result as T;
			},
		});
		if (isDataWithResponseInit(returned)) {
			return {
				result: returned.data,
				revalidate: (returned.init?.status ?? 200) < 400,
			};
		}

		return { result: returned, revalidate: true };
	} catch (error) {
		return { error: await toRouteErrorValue(error) };
	}
}

async function toRouteErrorValue(error: unknown): Promise<RouteErrorValue> {
	if (isRouteErrorResponse(error)) {
		return {
			__routeError: {
				status: error.status,
				statusText: error.statusText,
				data: error.data,
			},
		};
	}
	if (error instanceof Response) {
		return {
			__routeError: {
				status: error.status,
				statusText: error.statusText,
				data: await error.text(),
			},
		};
	}

	return {
		__routeError: {
			status: 500,
			statusText: "",
			error: {
				message: error instanceof Error ? error.message : String(error),
				stack: error instanceof Error ? error.stack : undefined,
			},
		},
	};
}

function isDataWithResponseInit(
	value: unknown,
): value is DataWithResponseInit<unknown> {
	return (
		typeof value === "object" &&
		value !== null &&
		(value as { type?: unknown }).type === "DataWithResponseInit"
	);
}

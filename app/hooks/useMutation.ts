import { type Accessor, action, createOptimistic } from "solid-js";
import { toastQueue } from "~/components/elements/Toast";
import { logger } from "~/utils/logger";

const UNREACHABLE_SERVER_MESSAGE =
	"Couldn't reach sendou.ink. Try again in a moment";
const FAILED_MESSAGE = "Something went wrong. Try again in a moment";

// browser only: the server never calls a mutation
const [pendingMutationCount, setPendingMutationCount] = createOptimistic(0);

/** How many mutations are in flight app-wide (client only), for the e2e idle marker. */
export const pendingMutations: Accessor<number> = pendingMutationCount;

export interface Mutation<TArgs extends unknown[], TResult> {
	/** Calls the mutation, resolving to its result or `undefined` when it failed (an error toast tells so). */
	(...args: TArgs): Promise<TResult | undefined>;
	/** Whether a call is in flight. */
	pending: Accessor<boolean>;
}

/**
 * A mutation server function (`api/*-mutations.ts`) for the UI to call. Each call runs in a Solid `action`, which
 * makes it single-flight: its response carries the fresh data of the queries it names for the page shown next,
 * redirects included, and the page updates once with all of it. `onResult` runs in the same update.
 *
 * `optimistic` writes the page's guess of the outcome (to a `createOptimisticStore` or `createOptimistic`) as the
 * call starts, so it shows at once; the guess reverts when the call settles, onto the fresh data or, when it
 * failed, the old.
 *
 * @example
 * const deleteBuild = useMutation(mutations.deleteBuild);
 * <SendouButton onClick={() => deleteBuild(build.id)} isPending={deleteBuild.pending()} />
 */
export function useMutation<TArgs extends unknown[], TResult>(
	mutation: (...args: TArgs) => Promise<TResult>,
	options?: {
		onResult?: (result: TResult) => void;
		optimistic?: (...args: TArgs) => void;
	},
): Mutation<TArgs, TResult> {
	const [pending, setPending] = createOptimistic(false);

	const run = action(function* (...args: TArgs) {
		setPending(true);
		setPendingMutationCount((count) => count + 1);
		options?.optimistic?.(...args);

		try {
			const result: TResult = yield mutation(...args);
			options?.onResult?.(result);

			return result;
		} catch (error) {
			showFailure(error);

			return undefined;
		}
	});

	return Object.assign(run, { pending });
}

function showFailure(error: unknown) {
	// a tab left open across a deploy: `useReloadOnNewDeploy` loads the page again
	if (isServerFunctionError(error) && error.unknownFunction) return;

	logger.warn("Mutation failed", error);

	toastQueue.add({
		message:
			isServerFunctionError(error) && error.status < 500
				? FAILED_MESSAGE
				: UNREACHABLE_SERVER_MESSAGE,
		variant: "error",
	});
}

function isServerFunctionError(
	error: unknown,
): error is Error & { status: number; unknownFunction?: boolean } {
	return error instanceof Error && typeof (error as any).status === "number";
}

import {
	type Accessor,
	action,
	createOptimistic,
	createSignal,
	getOwner,
	onFlush,
	runWithOwner,
} from "solid-js";
import { showServerToast, toastQueue } from "~/components/elements/Toast";
import { logger } from "~/utils/logger";
import {
	isErrorToastAnswer,
	isToastAnswer,
	JUST_UPDATED_TOAST,
	leaveFlashToast,
} from "~/utils/server-toast";

const UNREACHABLE_SERVER_MESSAGE =
	"Couldn't reach sendou.ink. Try again in a moment";
const FAILED_MESSAGE = "Something went wrong. Try again in a moment";

// browser only: the server never calls a mutation
const [pendingMutationCount, setPendingMutationCount] = createSignal(0);

/** How many mutations are in flight app-wide (client only), for the e2e idle marker. */
export const pendingMutations: Accessor<number> = pendingMutationCount;

export interface Mutation<TArgs extends unknown[], TResult> {
	/** Calls the mutation, resolving to its result or `undefined` when it failed or was refused (an error toast tells so). */
	(...args: TArgs): Promise<TResult | undefined>;
	/** Whether a call is in flight. */
	pending: Accessor<boolean>;
}

/**
 * A mutation server function (`api/*-mutations.ts`) for the UI to call. Each call runs in a Solid `action`, which
 * makes it single-flight: its response carries the fresh data of the queries it names for the page shown next,
 * redirects included, and the page updates once with all of it. A toast it answers with (`errorToast()`,
 * `successToast()`) is shown, an error one counting as failed. `onResult` runs in the same update, unless it failed.
 *
 * @example
 * const deleteBuild = useMutation(mutations.deleteBuild);
 * <SendouButton onClick={() => deleteBuild(build.id)} isPending={deleteBuild.pending()} />
 */
export function useMutation<TArgs extends unknown[], TResult>(
	mutation: (...args: TArgs) => Promise<TResult>,
	options?: { onResult?: (result: TResult) => void },
): Mutation<TArgs, TResult> {
	const [pending, setPending] = createOptimistic(false);

	const runAction = action(function* (...args: TArgs) {
		setPending(true);

		try {
			const result: TResult = yield mutation(...args);
			if (isToastAnswer(result)) showServerToast(result.toast);
			if (isErrorToastAnswer(result)) return undefined;

			options?.onResult?.(result);

			return result;
		} catch (error) {
			showFailure(error);

			return undefined;
		}
	});

	const run = (...args: TArgs) => {
		// outside the action: a signal two actions write makes each wait for the other
		onFlush(() => setPendingMutationCount((count) => count + 1));

		return runAction(...args).finally(() =>
			onFlush(() => setPendingMutationCount((count) => count - 1)),
		);
	};

	return Object.assign(run, { pending });
}

type MutationKey = string | number;

export interface KeyedMutation<TArgs extends unknown[], TResult> {
	/** Calls the mutation for the row `key` names, see {@link Mutation}. */
	(key: MutationKey, ...args: TArgs): Promise<TResult | undefined>;
	/** Whether a call for `key` is in flight. */
	isPendingFor: (key: MutationKey) => boolean;
}

/**
 * {@link useMutation} for a mutation called from many rows of a list, each showing only its own call as pending.
 *
 * @example
 * const removeMember = useKeyedMutation(mutations.removeMember);
 * <SendouButton onClick={() => removeMember(member.id, { userId: member.id })} isPending={removeMember.isPendingFor(member.id)} />
 */
export function useKeyedMutation<TArgs extends unknown[], TResult>(
	mutation: (...args: TArgs) => Promise<TResult>,
): KeyedMutation<TArgs, TResult> {
	// one per row: calls writing the same optimistic state finish together
	const owner = getOwner();
	const rows = new Map<MutationKey, Mutation<TArgs, TResult>>();
	const rowOf = (key: MutationKey) => {
		const known = rows.get(key);
		if (known) return known;

		const row = runWithOwner(owner, () => useMutation(mutation));
		rows.set(key, row);

		return row;
	};

	return Object.assign(
		(key: MutationKey, ...args: TArgs) => rowOf(key)(...args),
		{ isPendingFor: (key: MutationKey) => rowOf(key).pending() },
	);
}

function showFailure(error: unknown) {
	// a tab left open across a deploy: `useReloadOnNewDeploy` loads the page again, after a voice call at the latest
	if (isServerFunctionError(error) && error.unknownFunction) {
		showServerToast(JUST_UPDATED_TOAST);
		leaveFlashToast(JUST_UPDATED_TOAST);
		return;
	}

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

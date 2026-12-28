import { isResponseEnvelope, respond } from "@solidjs/web";
import { redirect } from "./http";
import type { Ok, Result } from "./result";
import {
	flashToastCookie,
	isErrorToastAnswer,
	type ServerToast,
	type ToastAnswer,
} from "./server-toast";

interface ErrorToastOptions {
	/** Keys of the queries to refresh, for an error telling that the page is out of date. Nothing is by default. */
	revalidate?: string | string[];
}

/** Asserts condition is truthy. Throws an error toast with given message otherwise, see {@link errorToast}. */
export function errorToastIfFalsy(
	condition: any,
	message: string,
	options?: ErrorToastOptions,
): asserts condition {
	if (condition) return;

	errorToast(message, options);
}

/** Asserts `Result` is `Ok`; on `Err` throws its error as an error toast, see {@link errorToast}. */
export function errorToastIfErr<T, E extends string>(
	value: Result<T, E>,
): asserts value is Ok<T> {
	if (!value.ok) {
		errorToast(value.error);
	}
}

/**
 * Ends a mutation early with an error toast on the page it was called from, as its answer: the call counts as failed.
 * Only for mutations and the core code they call, a query has nowhere to show one.
 */
export function errorToast(
	message: string,
	{ revalidate = [] }: ErrorToastOptions = {},
): never {
	throw respond<ToastAnswer>(
		{ toast: { message, variant: "error" } },
		{ revalidate },
	);
}

/** The message of a thrown {@link errorToast}, `null` for anything else. */
export function errorToastMessageOf(thrown: unknown) {
	return isResponseEnvelope(thrown) && isErrorToastAnswer(thrown.value)
		? thrown.value.toast.message
		: null;
}

/**
 * The answer of a mutation that shows a success toast, refreshing the queries of the `revalidate` keys
 * (`REVALIDATE_ALL` for every one), like a `reload()`. With `redirectTo` it also goes there, like a `redirect()`.
 *
 * @example
 * return successToast("Invite code reset", { revalidate: [queries.x.key] });
 */
export function successToast(
	message: string,
	{
		revalidate,
		redirectTo,
	}: { revalidate: string | string[]; redirectTo?: string },
) {
	return respond<ToastAnswer>(
		{ toast: { message, variant: "success" } },
		{
			revalidate,
			...(redirectTo
				? { status: 302, headers: { Location: redirectTo } }
				: undefined),
		},
	);
}

interface DocumentToastArgs {
	message: string;
	url: string;
	headers?: HeadersInit;
}

/** Throws a redirect of a document request to `url`, whose page shows a success toast with given message. */
export function successToastWithRedirect(args: DocumentToastArgs): never {
	throw redirectWithFlashToast(args, "success");
}

/** Throws a redirect of a document request to `url`, whose page shows an error toast with given message. */
export function errorToastWithRedirect(args: DocumentToastArgs): never {
	throw redirectWithFlashToast(args, "error");
}

function redirectWithFlashToast(
	{ message, url, headers: headersInit }: DocumentToastArgs,
	variant: ServerToast["variant"],
) {
	const headers = new Headers(headersInit);
	headers.append("Set-Cookie", flashToastCookie({ message, variant }));

	return redirect(url, { headers });
}

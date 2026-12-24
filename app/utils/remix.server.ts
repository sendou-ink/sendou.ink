import { isResponseEnvelope, markSafeError, respond } from "@solidjs/web";
import type { Namespace, TFunction } from "i18next";
import * as v from "valibot";
import type { navItems } from "~/components/layout/nav-items";
import { ServerConfig } from "~/config.server";
import type { Ok, Result } from "~/utils/result";
import type { AnySyncSchema } from "~/utils/schema";
import type { Params } from "./http";
import { redirect } from "./http";
import {
	flashToastCookie,
	isErrorToastAnswer,
	type ServerToast,
	type ToastAnswer,
} from "./server-toast";
import { isSameSitePath } from "./urls";

/** Throws a HTTP 404 (Not Found) response, ending execution of the query/mutation early */
export function notFound(): never {
	throw statusResponse(404);
}

/** Throws a HTTP 400 (Bad Request) response, ending execution of the query/mutation early */
export function badRequest(): never {
	throw statusResponse(400);
}

/** Throws a HTTP 401 (Unauthorized) response, ending execution of the query/mutation early */
export function unauthorized(): never {
	throw statusResponse(401);
}

/** Throws a HTTP 403 (Forbidden) response, ending execution of the query/mutation early */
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

/**
 * Pagination state for a query driven by the `page` search param (or `param` when given). `pagesCount`
 * is at least 1; a `page` past it throws a redirect to the last page (other search params preserved).
 */
export function paginate({
	url,
	page,
	pageSize,
	totalCount,
	param = "page",
}: {
	url: URL;
	page: number;
	pageSize: number;
	totalCount: number;
	/** The search param holding the page, for a page with more than one paginated list. */
	param?: string;
}): { currentPage: number; pagesCount: number } {
	return paginateQuery({
		page,
		pageSize,
		totalCount,
		pageHref: (lastPage) => {
			const searchParams = new URLSearchParams(url.searchParams);
			searchParams.set(param, String(lastPage));

			return `${url.pathname}?${searchParams.toString()}`;
		},
	});
}

/** {@link paginate} for a query, which has no URL of its own: `pageHref` gives the one of the last page. */
export function paginateQuery({
	page,
	pageSize,
	totalCount,
	pageHref,
}: {
	page: number;
	pageSize: number;
	totalCount: number;
	pageHref: (page: number) => string;
}): { currentPage: number; pagesCount: number } {
	const pagesCount = Math.max(1, Math.ceil(totalCount / pageSize));

	if (page > pagesCount) throw redirect(pageHref(pagesCount));

	return { currentPage: page, pagesCount };
}

/**
 * Whether the request loads a whole page: a link opened from outside, a reload or a typed URL. A
 * client-side navigation's or revalidation's data request is not one. Browsers lacking the
 * `Sec-Fetch-Dest` header count as not.
 */
export function isDocumentRequest(request: Request) {
	return request.headers.get("Sec-Fetch-Dest") === "document";
}

/** `paginate` for a list the query already holds whole: also returns the current page's slice of `items`. */
export function paginateItems<T>({
	url,
	page,
	pageSize,
	items,
}: {
	url: URL;
	page: number;
	pageSize: number;
	items: T[];
}): { items: T[]; currentPage: number; pagesCount: number } {
	const pagination = paginate({
		url,
		page,
		pageSize,
		totalCount: items.length,
	});

	return {
		items: items.slice(
			(pagination.currentPage - 1) * pageSize,
			pagination.currentPage * pageSize,
		),
		...pagination,
	};
}

/** {@link paginateItems} for a query, which has no URL of its own: `pageHref` gives the one of the last page. */
export function paginateQueryItems<T>({
	page,
	pageSize,
	items,
	pageHref,
}: {
	page: number;
	pageSize: number;
	items: T[];
	pageHref: (page: number) => string;
}): { items: T[]; currentPage: number; pagesCount: number } {
	const pagination = paginateQuery({
		page,
		pageSize,
		totalCount: items.length,
		pageHref,
	});

	return {
		items: items.slice((page - 1) * pageSize, page * pageSize),
		...pagination,
	};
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

export function formDataToObject(formData: FormData) {
	const result: Record<string, string | string[]> = {};

	for (const [key, value] of formData.entries()) {
		const newValue = String(value);
		const existingValue = result[key];

		if (Array.isArray(existingValue)) {
			existingValue.push(newValue);
		} else if (typeof existingValue === "string") {
			result[key] = [existingValue, newValue];
		} else {
			result[key] = newValue;
		}
	}

	return result;
}

const LOHI_TOKEN_HEADER_NAME = "Lohi-Token";

/** A `returnTo` form value narrowed to a same-site path, so that redirecting to it can not leave the site. */
export function safeReturnTo(value: FormDataEntryValue | null) {
	if (typeof value !== "string" || !isSameSitePath(value)) return null;

	return value;
}

/** Some endpoints can only be accessed with an auth token. Used by Lohi bot and cron jobs. */
export function canAccessLohiEndpoint(request: Request) {
	return request.headers.get(LOHI_TOKEN_HEADER_NAME) === ServerConfig.lohiToken;
}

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

export type Breadcrumb =
	| {
			imgPath: string;
			type: "IMAGE";
			href: string;
			text?: string;
			/** Seed for the identicon shown if `imgPath` fails to load. */
			identiconInput?: string;
	  }
	| { text: string; type: "TEXT"; href: string };

type BreadcrumbResult = Breadcrumb | Array<Breadcrumb> | undefined;

/** Route `handle` shape; read for all active routes via `useMatches()`. */
export type SendouRouteHandle = {
	/** i18n namespaces loaded for this route */
	i18n?: Namespace;

	/** A page naming its data in it awaits the query here (its cached value, the page having read it already). */
	breadcrumb?: (args: {
		match: { params: Params };
		t: TFunction<"common", undefined>;
	}) => BreadcrumbResult | Promise<BreadcrumbResult>;

	/** navItem active on this route, see nav-items.ts */
	navItemName?: (typeof navItems)[number]["name"];

	/**
	 * Parent layout's `<Main>` fills the whole content area (content stays centered at normal
	 * width) so a descendant like the bracket can grow wider than the page.
	 */
	mainBreakout?: boolean;

	/**
	 * Renders the page alone on a transparent body: no layout, ads, chat or other providers.
	 * For pages embedded elsewhere, e.g. broadcast overlays in OBS.
	 */
	bare?: boolean;

	/** The header offers the scanner's capture on this route even if this browser never captured before. */
	showScanner?: boolean;
};

/** A bodiless response of `status`, marked safe so production keeps it when it reaches the client (a query's 404 for the error page) instead of a generic `Error`. */
function statusResponse(status: number) {
	return markSafeError(new Response(null, { status }));
}

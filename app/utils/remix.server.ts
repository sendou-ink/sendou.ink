import { markSafeError } from "@solidjs/web";
import type { Namespace, TFunction } from "i18next";
import * as v from "valibot";
import type { navItems } from "~/components/layout/nav-items";
import { ServerConfig } from "~/config.server";
import type { Ok, Result } from "~/utils/result";
import type { AnySyncSchema } from "~/utils/schema";
import type { Params, UIMatch } from "./http";
import { redirect } from "./http";
import { currentRequestPath } from "./request-context.server";
import { isSameSitePath } from "./urls";

/** Throws a HTTP 404 (Not Found) response, ending execution of the loader/action early */
export function notFound(): never {
	throw statusResponse(404);
}

/** Throws a HTTP 400 (Bad Request) response, ending execution of the loader/action early */
export function badRequest(): never {
	throw statusResponse(400);
}

/** Throws a HTTP 401 (Unauthorized) response, ending execution of the loader/action early */
export function unauthorized(): never {
	throw statusResponse(401);
}

/** Throws a HTTP 403 (Forbidden) response, ending execution of the loader/action early */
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
 * Pagination state for a loader driven by the `page` search param (or `param` when given). `pagesCount`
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

/** `paginate` for a list the loader already holds whole: also returns the current page's slice of `items`. */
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

/** Asserts condition is truthy. Throws a redirect triggering an error toast with given message otherwise.  */
export function errorToastIfFalsy(
	condition: any,
	message: string,
): asserts condition {
	if (condition) return;

	errorToast(message);
}

/** Asserts `Result` is `Ok`; on `Err` throws a redirect showing the error as a toast. */
export function errorToastIfErr<T, E extends string>(
	value: Result<T, E>,
): asserts value is Ok<T> {
	if (!value.ok) {
		errorToast(value.error);
	}
}

/** Throws a redirect back to the current page triggering an error toast with given message.  */
export function errorToast(message: string): never {
	throw redirect(
		urlWithToastParam(currentRequestPath() ?? "", "__error", message),
	);
}

/** Whether a thrown value is the redirect of {@link errorToast} or {@link errorToastWithRedirect}. */
export function isErrorToast(thrown: unknown): thrown is Response {
	if (!(thrown instanceof Response)) return false;

	const [pathnameAndSearch] = splitOnce(
		thrown.headers.get("Location") ?? "",
		"#",
	);
	const [, search] = splitOnce(pathnameAndSearch, "?");

	return new URLSearchParams(search).has("__error");
}

/** Throws a redirect back to the current page triggering a success toast with given message.  */
export function successToast(message: string): never {
	throw redirect(
		urlWithToastParam(currentRequestPath() ?? "", "__success", message),
	);
}

/** Throws a redirect to `url` triggering a success toast with given message.  */
export function successToastWithRedirect({
	message,
	url,
	headers,
}: {
	message: string;
	url: string;
	headers?: HeadersInit;
}): never {
	throw redirect(urlWithToastParam(url, "__success", message), { headers });
}

/** Throws a redirect to `url` triggering an error toast with given message.  */
export function errorToastWithRedirect({
	message,
	url,
	headers,
}: {
	message: string;
	url: string;
	headers?: HeadersInit;
}): never {
	throw redirect(urlWithToastParam(url, "__error", message), { headers });
}

function urlWithToastParam(
	url: string,
	param: "__error" | "__success",
	message: string,
) {
	const [pathnameAndSearch, hash] = splitOnce(url, "#");
	const [pathname, search] = splitOnce(pathnameAndSearch, "?");

	const searchParams = new URLSearchParams(search);
	searchParams.delete("__error");
	searchParams.delete("__success");
	searchParams.set(param, message);

	return `${pathname}?${searchParams}${hash ? `#${hash}` : ""}`;
}

function splitOnce(value: string, separator: string) {
	const index = value.indexOf(separator);

	return index === -1
		? ([value, undefined] as const)
		: ([value.slice(0, index), value.slice(index + 1)] as const);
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

	/** A route reading its data from a query awaits it here (the query's cached value, the page having read it already). */
	breadcrumb?: (args: {
		match: UIMatch;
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
